// Pure sender logic: every side effect goes through `deps`. No imports except _shared siblings.
import { localDayStartUtc } from "./schedule.ts";
import { decideSend, isInvalidGrant, isRateLimit, retryDelaySec } from "./send-rules.ts";
import type { Log } from "./log.ts";

export type RecipientRow = { id: string; user_id: string; campaign_id: string; email: string; subject: string | null; body: string | null; status: string; attempts: number };
export type CampaignRow = { id: string; status: string; daily_limit: number; window_start: string; window_end: string };

export interface SenderDeps {
  /** optional structured logger: records the real reason at every place an error is handled instead of thrown */
  log?: Log;
  now(): Date;
  rng(): number;
  readBatch(qty: number): Promise<{ msgId: number; recipientId: string }[]>;
  ack(msgId: number): Promise<void>;
  archive(msgId: number): Promise<void>;
  enqueue(recipientId: string, delaySec: number): Promise<void>;
  getRecipient(id: string): Promise<RecipientRow | null>;
  getCampaign(id: string): Promise<CampaignRow | null>;
  getUser(userId: string): Promise<{ timezone: string; address: string }>;
  isBlocked(userId: string, email: string): Promise<boolean>;
  countSentSince(userId: string, since: Date): Promise<number>;
  updateRecipient(id: string, patch: { status?: string; attempts?: number; gmail_thread_id?: string }): Promise<void>;
  recordSent(r: { userId: string; recipientId: string; gmailMessageId: string; threadId: string }): Promise<void>;
  countOpen(campaignId: string): Promise<number>; // recipients still queued/approved
  setCampaignStatus(campaignId: string, status: string): Promise<void>;
  pauseUserCampaigns(userId: string): Promise<void>;
  markConnectionBroken(userId: string): Promise<void>;
  /** atomically moves queued/approved -> sending; false when another run already owns the row */
  claim(recipientId: string): Promise<boolean>;
  /** rows currently claimed ('sending') by any run for this user, including the one just claimed */
  countInFlight(userId: string): Promise<number>;
  /** requeues claims older than 30 min that never got sent; returns how many */
  recoverStuck(): Promise<number>;
  getAccessToken(userId: string): Promise<string>;
  send(accessToken: string, m: { from: string; to: string; subject: string; body: string }): Promise<{ id: string; threadId: string }>;
}

export type RunSummary = { read: number; sent: number; deferred: number; dropped: number; skipped: number; retried: number; failed: number; ignored: number };

export async function runSender(deps: SenderDeps, batch = 20): Promise<RunSummary> {
  const sum: RunSummary = { read: 0, sent: 0, deferred: 0, dropped: 0, skipped: 0, retried: 0, failed: 0, ignored: 0 };
  const tokens = new Map<string, string>(); // one access token per user per run
  const broken = new Set<string>();
  const limited = new Set<string>();
  const log: Log = deps.log ?? (() => {});
  let deferIdx = 0;

  const maybeDone = async (c: CampaignRow) => {
    if (c.status === "sending" && (await deps.countOpen(c.id)) === 0) await deps.setCampaignStatus(c.id, "done");
  };

  const breakUser = async (r: RecipientRow, msgId: number) => {
    broken.add(r.user_id);
    await deps.markConnectionBroken(r.user_id);
    await deps.pauseUserCampaigns(r.user_id);
    await deps.updateRecipient(r.id, { status: "approved" }); // resumable after reconnect
    await deps.ack(msgId);
    sum.dropped++;
  };

  await deps.recoverStuck().catch((err) => { log("error", "recover_stuck.failed", { err }); return 0; }); // best effort: never block sending on housekeeping

  for (const msg of await deps.readBatch(batch)) {
    sum.read++;
    const r = await deps.getRecipient(msg.recipientId);
    if (!r) { await deps.ack(msg.msgId); sum.ignored++; continue; }
    if (broken.has(r.user_id)) continue; // leave it: reappears, campaign is paused by then
    if (r.status !== "queued" && r.status !== "approved") { await deps.ack(msg.msgId); sum.ignored++; continue; } // already sent/replied/...: no double send
    if (limited.has(r.user_id)) { await deps.enqueue(r.id, 3600); await deps.ack(msg.msgId); sum.deferred++; continue; }
    const c = await deps.getCampaign(r.campaign_id);
    if (!c) { await deps.ack(msg.msgId); sum.ignored++; continue; }

    const now = deps.now();
    const u = await deps.getUser(r.user_id);
    const window = { start: c.window_start, end: c.window_end };
    const sentToday = await deps.countSentSince(r.user_id, localDayStartUtc(now, u.timezone));
    const d = decideSend({
      campaignStatus: c.status, now, window, timezone: u.timezone, dailyLimit: c.daily_limit,
      sentToday,
      blocked: await deps.isBlocked(r.user_id, r.email),
    });
    if (d.action === "drop_paused") { await deps.updateRecipient(r.id, { status: "approved" }); await deps.ack(msg.msgId); sum.dropped++; continue; }
    if (d.action === "skip_blocked") { await deps.updateRecipient(r.id, { status: "skipped" }); await deps.ack(msg.msgId); sum.skipped++; await maybeDone(c); continue; }
    if (d.action === "defer") {
      // shortcut: spreads deferrals inside one run only (60-180 s apart); overlapping runs may still bunch at window open
      deferIdx++;
      await deps.enqueue(r.id, d.delaySec + (deferIdx - 1) * (60 + Math.floor(deps.rng() * 121)));
      await deps.ack(msg.msgId);
      sum.deferred++;
      continue;
    }

    // another run (overlapping cron, duplicate queue message) may own this row: claim before any send
    if (!(await deps.claim(r.id))) { await deps.ack(msg.msgId); sum.ignored++; continue; }
    // overlapping runs can each pass the count above: re-check with in-flight claims included and back off if over the limit
    if (sentToday + (await deps.countInFlight(r.user_id)) > c.daily_limit) {
      await deps.updateRecipient(r.id, { status: "queued" });
      await deps.enqueue(r.id, 600);
      await deps.ack(msg.msgId);
      sum.deferred++;
      continue;
    }

    let tok = tokens.get(r.user_id);
    if (!tok) {
      try {
        tok = await deps.getAccessToken(r.user_id);
        tokens.set(r.user_id, tok);
      } catch (err) {
        if (isInvalidGrant(err)) { log("warn", "token.invalid_grant", { err, userId: r.user_id, recipientId: r.id }); await breakUser(r, msg.msgId); continue; }
        log("error", "token.refresh_failed", { err, userId: r.user_id, recipientId: r.id });
        // Google token endpoint hiccup: not a failed send attempt, try again later
        await deps.updateRecipient(r.id, { status: "queued" });
        await deps.enqueue(r.id, 600);
        await deps.ack(msg.msgId);
        sum.deferred++;
        continue;
      }
    }

    let sent: { id: string; threadId: string };
    try {
      sent = await deps.send(tok, { from: u.address, to: r.email, subject: r.subject ?? "", body: r.body ?? "" });
    } catch (err) {
      if (isInvalidGrant(err)) {
        log("warn", "send.invalid_grant", { err, userId: r.user_id, recipientId: r.id });
        await breakUser(r, msg.msgId);
      } else if (isRateLimit(err)) {
        log("warn", "send.rate_limited", { err, userId: r.user_id, recipientId: r.id });
        limited.add(r.user_id);
        await deps.updateRecipient(r.id, { status: "queued" });
        await deps.enqueue(r.id, 3600);
        await deps.ack(msg.msgId);
        sum.deferred++;
      } else {
        const attempts = r.attempts + 1;
        const delay = retryDelaySec(attempts);
        log("error", delay === null ? "send.failed_final" : "send.failed_will_retry", { err, userId: r.user_id, recipientId: r.id, attempts, retryInSec: delay });
        if (delay === null) {
          await deps.updateRecipient(r.id, { status: "failed", attempts });
          await deps.archive(msg.msgId);
          sum.failed++;
          await maybeDone(c);
        } else {
          await deps.updateRecipient(r.id, { status: "queued", attempts });
          await deps.enqueue(r.id, delay);
          await deps.ack(msg.msgId);
          sum.retried++;
        }
      }
      continue;
    }

    // Mail is out. Never let a bookkeeping error here trigger a re-send: always ack.
    // send_log first (recover_stuck_sends treats a logged row as sent, never re-queues it), one retry for each write.
    const twice = async (f: () => Promise<void>) => { try { await f(); } catch (err) { log("warn", "bookkeeping.retry", { err, recipientId: r.id }); await f(); } };
    try {
      await twice(() => deps.recordSent({ userId: r.user_id, recipientId: r.id, gmailMessageId: sent.id, threadId: sent.threadId }));
      await twice(() => deps.updateRecipient(r.id, { status: "sent", gmail_thread_id: sent.threadId }));
    } catch (err) { log("error", "bookkeeping.failed_after_send", { err, recipientId: r.id, gmailMessageId: sent.id }); /* DB down after the mail went out: row stays 'sending'; if logged, recovery marks it sent, else it is re-queued (known one-off duplicate risk) */ }
    await deps.ack(msg.msgId);
    sum.sent++;
    await maybeDone(c);
  }
  return sum;
}

// Pure sender logic: every side effect goes through `deps`. No imports except _shared siblings.
import { localDayStartUtc } from "./schedule.ts";
import { decideSend, isInvalidGrant, isRateLimit, retryDelaySec } from "./send-rules.ts";

export type RecipientRow = { id: string; user_id: string; campaign_id: string; email: string; subject: string | null; body: string | null; status: string; attempts: number };
export type CampaignRow = { id: string; status: string; daily_limit: number; window_start: string; window_end: string };

export interface SenderDeps {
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

  await deps.recoverStuck().catch(() => 0); // best effort: never block sending on housekeeping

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
        if (isInvalidGrant(err)) { await breakUser(r, msg.msgId); continue; }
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
        await breakUser(r, msg.msgId);
      } else if (isRateLimit(err)) {
        limited.add(r.user_id);
        await deps.updateRecipient(r.id, { status: "queued" });
        await deps.enqueue(r.id, 3600);
        await deps.ack(msg.msgId);
        sum.deferred++;
      } else {
        const attempts = r.attempts + 1;
        const delay = retryDelaySec(attempts);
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
    try {
      await deps.updateRecipient(r.id, { status: "sent", gmail_thread_id: sent.threadId });
      await deps.recordSent({ userId: r.user_id, recipientId: r.id, gmailMessageId: sent.id, threadId: sent.threadId });
    } catch { /* ids only; recipient stays 'sending' (never claimable again, so no re-send); fix by hand */ }
    await deps.ack(msg.msgId);
    sum.sent++;
    await maybeDone(c);
  }
  return sum;
}

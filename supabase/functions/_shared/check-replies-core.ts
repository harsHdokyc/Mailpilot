import { bounceRateExceeded, bouncedAddresses, classifyThread, isOptOut, type ThreadMessage } from "./replies.ts";
import type { Log } from "./log.ts";

export type Sent = { id: string; email: string; campaignId: string; threadId: string };
export type Counts = { sent: number; replied: number; bounced: number };

export interface Deps {
  /** optional structured logger: records why a thread or user was skipped */
  log?: Log;
  /** thread ids that got mail from someone else in the last few days (one cheap list call). Without it every sent thread is read. */
  recentInbound?(userId: string): Promise<Set<string>>;
  /** true = read every thread and search bounce notices (safety net, run every 15th minute); false = only threads with new inbound mail */
  fullScan?: boolean;
  /** users whose connection is ok and has the gmail.readonly scope */
  usersWithReadAccess(): Promise<{ userId: string; address: string }[]>;
  /** recipients of this user with status 'sent' and a thread id */
  listSent(userId: string): Promise<Sent[]>;
  getThread(userId: string, threadId: string): Promise<ThreadMessage[]>;
  /** messages from mailer-daemon in the last 2 days (snippet only) */
  searchBounces(userId: string): Promise<ThreadMessage[]>;
  markReplied(r: Sent, m: ThreadMessage): Promise<void>;
  markBounced(r: Sent): Promise<void>;
  addBlock(userId: string, email: string, reason: string): Promise<void>;
  campaignCounts(campaignId: string): Promise<Counts>;
  /** pauses the campaign only if it is currently 'sending'; returns true when it paused */
  pauseCampaign(campaignId: string): Promise<boolean>;
  /** user revoked access: connection -> broken, campaigns paused */
  markBroken(userId: string): Promise<void>;
}

export type Summary = { users: number; replied: number; bounced: number; blocked: number; paused: string[] };

export async function runCheckReplies(deps: Deps): Promise<Summary> {
  const out: Summary = { users: 0, replied: 0, bounced: 0, blocked: 0, paused: [] };
  const log: Log = deps.log ?? (() => {});

  for (const u of await deps.usersWithReadAccess()) {
    out.users++;
    const touched = new Set<string>();
    try {
      const sent = await deps.listSent(u.userId);
      const done = new Set<string>(); // recipient ids already resolved this run

      // Fast path (every minute): only open threads that actually received new mail. Falls back to reading all of them.
      let inbound: Set<string> | null = null;
      if (deps.recentInbound && !deps.fullScan) {
        try { inbound = await deps.recentInbound(u.userId); } catch (e) {
          if (e instanceof Error && e.message === "invalid_grant") throw e;
          log("warn", "inbound.list_failed", { err: e, userId: u.userId });
        }
      }

      // 1) replies and bounces that arrived inside the sent thread
      for (const r of sent) {
        if (inbound && !inbound.has(r.threadId)) continue;
        let msgs: ThreadMessage[];
        try { msgs = await deps.getThread(u.userId, r.threadId); } catch (e) {
          if (e instanceof Error && e.message === "invalid_grant") throw e;
          log("warn", "thread.skipped", { err: e, recipientId: r.id });
          continue; // deleted/unreadable thread: skip it, do not abort the whole user
        }
        const { bounce, reply } = classifyThread(msgs, u.address);
        if (bounce) {
          await deps.markBounced(r);
          done.add(r.id);
          touched.add(r.campaignId);
          out.bounced++;
        } else if (reply) {
          await deps.markReplied(r, reply);
          done.add(r.id);
          touched.add(r.campaignId);
          out.replied++;
          if (isOptOut(reply.snippet)) {
            await deps.addBlock(u.userId, r.email, "opt-out reply");
            out.blocked++;
          }
        }
      }

      // 2) bounce notices that Gmail did not thread with the original mail
      const open = new Map(sent.filter((r) => !done.has(r.id)).map((r) => [r.email.toLowerCase(), r]));
      if (open.size > 0 && !inbound) { // bounce search is the expensive part: only on full scans (in-thread bounces are caught above)
        for (const m of await deps.searchBounces(u.userId)) {
          for (const addr of bouncedAddresses(m.snippet, open.keys())) {
            const r = open.get(addr)!;
            await deps.markBounced(r);
            open.delete(addr);
            touched.add(r.campaignId);
            out.bounced++;
          }
        }
      }

      // 3) auto-pause campaigns over the bounce limit
      for (const campaignId of touched) {
        if (bounceRateExceeded(await deps.campaignCounts(campaignId)) && (await deps.pauseCampaign(campaignId))) {
          out.paused.push(campaignId);
        }
      }
    } catch (e) {
      if (e instanceof Error && e.message === "invalid_grant") {
        log("warn", "user.connection_broken", { err: e, userId: u.userId });
        await deps.markBroken(u.userId);
      } else {
        log("error", "user.failed", { err: e, userId: u.userId }); // skip this user this round, the next cron run tries again
      }
    }
  }
  return out;
}

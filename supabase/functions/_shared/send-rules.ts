import { nextDayWindowStart, nextWindowStart, type Window } from "./schedule.ts";

export type SendDecision =
  | { action: "send" }
  | { action: "drop_paused" }
  | { action: "skip_blocked" }
  | { action: "defer"; delaySec: number };

export function decideSend(o: {
  campaignStatus: string; now: Date; window: Window; timezone: string; sentToday: number; dailyLimit: number; blocked: boolean;
}): SendDecision {
  if (o.campaignStatus !== "sending") return { action: "drop_paused" };
  if (o.blocked) return { action: "skip_blocked" };
  const inWindow = nextWindowStart(o.now, o.window, o.timezone).getTime() === o.now.getTime();
  const next = !inWindow
    ? nextWindowStart(o.now, o.window, o.timezone)
    : o.sentToday >= o.dailyLimit
      ? nextDayWindowStart(o.now, o.window, o.timezone)
      : null;
  if (!next) return { action: "send" };
  return { action: "defer", delaySec: Math.max(1, Math.ceil((next.getTime() - o.now.getTime()) / 1000)) };
}

/** `attempts` = failures so far including this one. null => give up (mark failed). */
export function retryDelaySec(attempts: number): number | null {
  const d = [120, 600, 1800]; // 2 min, 10 min, 30 min
  return attempts >= 3 || attempts < 1 ? null : d[attempts - 1];
}

const fields = (err: unknown) => {
  const e = (err ?? {}) as { message?: unknown; status?: unknown; reason?: unknown };
  return { msg: String(e.message ?? err ?? ""), status: e.status, reason: String(e.reason ?? "") };
};

export function isRateLimit(err: unknown): boolean {
  const { msg, status, reason } = fields(err);
  return status === 429 || /gmail_429|rateLimitExceeded/i.test(msg + " " + reason);
}

export function isInvalidGrant(err: unknown): boolean {
  const { msg, reason } = fields(err);
  return /invalid_grant/.test(msg + " " + reason);
}

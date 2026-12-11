import type { TrackingRow } from "./queries";

export type Filter = "all" | "replied" | "sent" | "scheduled" | "attention";
export const WAITING = ["approved", "queued", "sending"];
export const isAttention = (r: Pick<TrackingRow, "status" | "issues">) => r.status === "pending" && !!r.issues?.length;
const isSent = (s: string) => ["sent", "replied", "bounced"].includes(s);

export function countRows(rows: Pick<TrackingRow, "status" | "issues">[]) {
  const n = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  return {
    scheduled: n((r) => WAITING.includes(r.status)),
    sent: n((r) => isSent(r.status)),
    replied: n((r) => r.status === "replied"),
    bounced: n((r) => r.status === "bounced"),
    failed: n((r) => r.status === "failed"),
    attention: n(isAttention),
  };
}

// "Sent" tab shows everything that went out and was not replied to or bounced.
export function filterRows<T extends Pick<TrackingRow, "status" | "issues">>(rows: T[], f: Filter): T[] {
  const keep = f === "all" ? () => true : f === "replied" ? (r: T) => r.status === "replied" : f === "sent" ? (r: T) => r.status === "sent"
    : f === "scheduled" ? (r: T) => WAITING.includes(r.status) : isAttention;
  return rows.filter(keep);
}

/** Needs-attention rows first, otherwise the incoming (email) order is kept. */
export const pinAttention = <T extends Pick<TrackingRow, "status" | "issues">>(rows: T[]): T[] => [...rows.filter(isAttention), ...rows.filter((r) => !isAttention(r))];

export const MIN_SENDS = 30;
export const MIN_GAP_PTS = 5;
type Arm = { sent: number; replied: number };
/** Honest A/B call: never names a leader on small samples or a gap under 5 percentage points. */
export function abVerdict(a: Arm, b: Arm): { kind: "early" | "tie" | "a" | "b"; text: string } {
  if (a.sent < MIN_SENDS || b.sent < MIN_SENDS) return { kind: "early", text: `Too early to call a winner: ${Math.min(a.sent, b.sent)} sends on the smaller side, need ${MIN_SENDS} each.` };
  const gap = (b.replied / b.sent - a.replied / a.sent) * 100;
  if (Math.abs(gap) < MIN_GAP_PTS) return { kind: "tie", text: `No clear difference: the gap is ${Math.abs(gap).toFixed(1)} points.` };
  return gap > 0 ? { kind: "b", text: `B is ahead by ${gap.toFixed(1)} points.` } : { kind: "a", text: `A is ahead by ${(-gap).toFixed(1)} points.` };
}

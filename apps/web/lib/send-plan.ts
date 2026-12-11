import { computeSchedule } from "./scheduling";

// Deterministic rng so the preview does not flicker. The real send uses Math.random, so exact minutes can differ by the +-30% gap jitter.
function seeded(seed = 7) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type SendPlan = { times: Date[]; first: Date; last: Date; today: number; days: number; perDayMax: number };

/** Mirrors how approve/route.ts calls computeSchedule (empty window = any time of day). null when there is nothing to plan or the settings are invalid. */
export function planSend(o: { count: number; dailyLimit: number; gapMin: number; windowStart?: string; windowEnd?: string; timezone: string; now: Date; startAt?: Date }): SendPlan | null {
  if (!(o.count > 0)) return null;
  let times: Date[];
  try {
    times = computeSchedule({
      count: o.count, dailyLimit: o.dailyLimit, windowStart: o.windowStart || "00:00", windowEnd: o.windowEnd || "23:59",
      timezone: o.timezone, now: o.now, rng: seeded(), gapSec: Math.round(o.gapMin * 60), startAt: o.startAt,
    });
  } catch {
    return null;
  }
  if (!times.length) return null;
  const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: o.timezone }); // local calendar day
  const key = (d: Date) => dayFmt.format(d);
  const perDay = new Map<string, number>();
  for (const t of times) perDay.set(key(t), (perDay.get(key(t)) ?? 0) + 1);
  return { times, first: times[0], last: times[times.length - 1], today: perDay.get(key(o.now)) ?? 0, days: perDay.size, perDayMax: Math.max(...perDay.values()) };
}

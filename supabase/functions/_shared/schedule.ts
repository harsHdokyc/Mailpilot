// Time-zone aware scheduling helpers. No imports, web-standard APIs + Intl only (Node and Deno).
export type Window = { start: string; end: string }; // "HH:MM" or "HH:MM:SS" local time

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Local calendar fields of `date` in `tz`. Throws RangeError for an unknown time zone. */
export function zonedParts(date: Date, tz: string) {
  const o: Record<string, number> = {};
  for (const p of fmt(tz).formatToParts(date)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour, min: o.minute, s: o.second };
}

/** UTC instant for local wall time y-m-d h:min in `tz` (month 1-12; overflow days/months normalise). */
export function zonedToUtc(y: number, m: number, d: number, h: number, min: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const offsetAt = (t: number) => {
    const p = zonedParts(new Date(t), tz);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(t / 1000) * 1000;
  };
  let t = guess - offsetAt(guess);
  t = guess - offsetAt(t); // second pass fixes instants near a DST change
  return new Date(t);
}

export function localDayStartUtc(date: Date, tz: string): Date {
  const p = zonedParts(date, tz);
  return zonedToUtc(p.y, p.m, p.d, 0, 0, tz);
}

const hm = (s: string): [number, number] => {
  const [h, m] = s.split(":");
  return [Number(h), Number(m ?? 0)];
};

function bounds(y: number, m: number, d: number, w: Window, tz: string) {
  const [sh, sm] = hm(w.start);
  const [eh, em] = hm(w.end);
  return { s: zonedToUtc(y, m, d, sh, sm, tz), e: zonedToUtc(y, m, d, eh, em, tz) };
}

const nextDay = (y: number, m: number, d: number) => {
  const n = new Date(Date.UTC(y, m - 1, d + 1));
  return { y: n.getUTCFullYear(), m: n.getUTCMonth() + 1, d: n.getUTCDate() };
};

/** Start of the window on the local day after `now`. */
export function nextDayWindowStart(now: Date, w: Window, tz: string): Date {
  const p = zonedParts(now, tz);
  const n = nextDay(p.y, p.m, p.d);
  return bounds(n.y, n.m, n.d, w, tz).s;
}

/** Earliest instant >= now that is inside the window: now itself, today's start, or tomorrow's start. */
export function nextWindowStart(now: Date, w: Window, tz: string): Date {
  const p = zonedParts(now, tz);
  const { s, e } = bounds(p.y, p.m, p.d, w, tz);
  if (now < s) return s;
  if (now < e) return now;
  return nextDayWindowStart(now, w, tz);
}

/** gapSec: average seconds between emails (each gap is jittered +-30% so it does not look automated); default 60-180 s.
 *  startAt: do not start before this instant (scheduled campaigns). */
export function computeSchedule(o: {
  count: number; dailyLimit: number; windowStart: string; windowEnd: string; timezone: string; now: Date; rng: () => number;
  gapSec?: number; startAt?: Date;
}): Date[] {
  const { count, timezone: tz } = o;
  const limit = Math.min(100, Math.max(1, Math.floor(o.dailyLimit)));
  const w: Window = { start: o.windowStart, end: o.windowEnd };
  const out: Date[] = [];
  if (count <= 0) return out;
  const from = o.startAt && o.startAt > o.now ? o.startAt : o.now;
  let t = nextWindowStart(from, w, tz).getTime();
  let p = zonedParts(new Date(t), tz);
  let { e } = bounds(p.y, p.m, p.d, w, tz);
  if (!(bounds(p.y, p.m, p.d, w, tz).s < e)) throw new Error("window_end must be after window_start");
  let n = 0;
  while (out.length < count) {
    if (n >= limit || t >= e.getTime()) {
      const d = nextDay(p.y, p.m, p.d);
      p = { ...p, ...d };
      const b = bounds(p.y, p.m, p.d, w, tz);
      t = b.s.getTime();
      e = b.e;
      n = 0;
    }
    out.push(new Date(t));
    n++;
    const gap = o.gapSec ? Math.round(o.gapSec * (0.7 + o.rng() * 0.6)) : 60 + Math.floor(o.rng() * 121);
    t += gap * 1000;
  }
  return out;
}

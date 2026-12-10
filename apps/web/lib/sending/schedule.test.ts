import { describe, expect, it } from "vitest";
import { computeSchedule, localDayStartUtc, nextWindowStart, zonedParts, zonedToUtc } from "../../../../supabase/functions/_shared/schedule";

const W = { start: "10:00", end: "18:00" };

describe("zoned helpers", () => {
  it("Asia/Kolkata is UTC+5:30", () => {
    expect(zonedToUtc(2026, 3, 1, 10, 0, "Asia/Kolkata").toISOString()).toBe("2026-03-01T04:30:00.000Z");
    expect(zonedParts(new Date("2026-03-01T04:30:00Z"), "Asia/Kolkata")).toMatchObject({ y: 2026, m: 3, d: 1, h: 10, min: 0 });
  });
  it("America/New_York across DST (2026-03-08)", () => {
    expect(zonedToUtc(2026, 3, 7, 10, 0, "America/New_York").toISOString()).toBe("2026-03-07T15:00:00.000Z"); // EST
    expect(zonedToUtc(2026, 3, 9, 10, 0, "America/New_York").toISOString()).toBe("2026-03-09T14:00:00.000Z"); // EDT
    expect(zonedToUtc(2026, 11, 2, 10, 0, "America/New_York").toISOString()).toBe("2026-11-02T15:00:00.000Z"); // EST again
  });
  it("localDayStartUtc", () => {
    expect(localDayStartUtc(new Date("2026-03-09T03:00:00Z"), "America/New_York").toISOString()).toBe("2026-03-08T05:00:00.000Z");
  });
});

describe("nextWindowStart", () => {
  const tz = "Asia/Kolkata";
  it("before / inside / after window", () => {
    expect(nextWindowStart(new Date("2026-03-01T01:00:00Z"), W, tz).toISOString()).toBe("2026-03-01T04:30:00.000Z");
    const mid = new Date("2026-03-01T08:00:00Z");
    expect(nextWindowStart(mid, W, tz)).toEqual(mid);
    expect(nextWindowStart(new Date("2026-03-01T13:00:00Z"), W, tz).toISOString()).toBe("2026-03-02T04:30:00.000Z");
  });
});

describe("computeSchedule", () => {
  const base = { windowStart: "10:00", windowEnd: "18:00", timezone: "Asia/Kolkata" };
  it("first slot is window start, gaps 60-180 s, daily limit respected, rolls to next day", () => {
    let i = 0;
    const rng = () => [0, 0.99, 0.5][i++ % 3];
    const out = computeSchedule({ ...base, count: 7, dailyLimit: 3, now: new Date("2026-03-01T01:00:00Z"), rng });
    expect(out[0].toISOString()).toBe("2026-03-01T04:30:00.000Z");
    for (let k = 1; k < 3; k++) {
      const gap = (out[k].getTime() - out[k - 1].getTime()) / 1000;
      expect(gap).toBeGreaterThanOrEqual(60);
      expect(gap).toBeLessThanOrEqual(180);
    }
    const perDay: Record<string, number> = {};
    for (const t of out) { const p = zonedParts(t, base.timezone); const k = `${p.m}-${p.d}`; perDay[k] = (perDay[k] ?? 0) + 1; }
    expect(Object.values(perDay)).toEqual([3, 3, 1]);
    expect(out[3].toISOString()).toBe("2026-03-02T04:30:00.000Z");
  });
  it("starts at now when inside the window", () => {
    const now = new Date("2026-03-01T08:00:00Z");
    expect(computeSchedule({ ...base, count: 1, dailyLimit: 10, now, rng: () => 0 })[0]).toEqual(now);
  });
  it("moves to next day when the window runs out", () => {
    // 17:59 local start, 180 s gaps: second email would pass 18:00
    const now = zonedToUtc(2026, 3, 1, 17, 59, "Asia/Kolkata");
    const out = computeSchedule({ ...base, count: 2, dailyLimit: 50, now, rng: () => 0.99 });
    expect(out[1].toISOString()).toBe("2026-03-02T04:30:00.000Z");
  });
  it("keeps 10:00 local across the New York DST change", () => {
    const out = computeSchedule({ windowStart: "10:00", windowEnd: "18:00", timezone: "America/New_York", count: 3, dailyLimit: 1, now: new Date("2026-03-07T12:00:00Z"), rng: () => 0 });
    expect(out.map((d) => d.toISOString())).toEqual(["2026-03-07T15:00:00.000Z", "2026-03-08T14:00:00.000Z", "2026-03-09T14:00:00.000Z"]);
  });
  it("gapSec sets the average gap with +-30% jitter", () => {
    const now = new Date("2026-03-01T08:00:00Z");
    const low = computeSchedule({ ...base, count: 2, dailyLimit: 50, now, rng: () => 0, gapSec: 300 });
    const high = computeSchedule({ ...base, count: 2, dailyLimit: 50, now, rng: () => 0.9999, gapSec: 300 });
    expect((low[1].getTime() - low[0].getTime()) / 1000).toBe(210);
    expect((high[1].getTime() - high[0].getTime()) / 1000).toBe(390);
  });
  it("startAt delays the first email (scheduled campaign), but never starts in the past", () => {
    const now = new Date("2026-03-01T08:00:00Z");
    const later = new Date("2026-03-01T10:00:00Z");
    expect(computeSchedule({ ...base, count: 1, dailyLimit: 10, now, rng: () => 0, startAt: later })[0]).toEqual(later);
    expect(computeSchedule({ ...base, count: 1, dailyLimit: 10, now, rng: () => 0, startAt: new Date("2026-03-01T06:00:00Z") })[0]).toEqual(now);
  });
  it("rejects an empty window", () => {
    expect(() => computeSchedule({ ...base, windowEnd: "10:00", count: 1, dailyLimit: 5, now: new Date(), rng: () => 0 })).toThrow();
  });
});

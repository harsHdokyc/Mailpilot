import { describe, expect, it } from "vitest";
import { planSend } from "./send-plan";

const now = new Date("2026-12-11T07:00:00Z"); // 12:30 in Asia/Kolkata
const base = { count: 5, dailyLimit: 30, gapMin: 5, timezone: "Asia/Kolkata", now };

describe("planSend", () => {
  it("starts now, is deterministic and spaced about one gap apart", () => {
    const a = planSend(base)!;
    expect(a.first.getTime()).toBe(now.getTime());
    expect(planSend(base)!.times.map(Number)).toEqual(a.times.map(Number));
    const mins = (a.last.getTime() - a.first.getTime()) / 60_000;
    expect(mins).toBeGreaterThan(4 * 5 * 0.7 - 1);
    expect(mins).toBeLessThan(4 * 5 * 1.3 + 1);
    expect([a.today, a.days, a.perDayMax]).toEqual([5, 1, 5]);
  });
  it("spills to the next day when the daily limit is hit", () => {
    const p = planSend({ ...base, count: 5, dailyLimit: 2, windowStart: "09:00", windowEnd: "18:00" })!;
    expect(p.days).toBe(3);
    expect(p.perDayMax).toBe(2);
    expect(p.today).toBe(2);
  });
  it("respects a window that has already closed today and a scheduled start", () => {
    const p = planSend({ ...base, windowStart: "09:00", windowEnd: "10:00" })!;
    expect(p.today).toBe(0);
    expect(p.first.toISOString()).toBe("2026-12-12T03:30:00.000Z");
    const s = planSend({ ...base, startAt: new Date("2026-12-15T04:00:00Z") })!;
    expect(s.first.toISOString()).toBe("2026-12-15T04:00:00.000Z");
  });
  it("returns null for nothing to send or bad settings", () => {
    expect(planSend({ ...base, count: 0 })).toBeNull();
    expect(planSend({ ...base, windowStart: "18:00", windowEnd: "09:00" })).toBeNull();
    expect(planSend({ ...base, timezone: "Nope/Zone" })).toBeNull();
  });
});

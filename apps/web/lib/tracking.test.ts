import { describe, expect, it } from "vitest";
import { abVerdict, countRows, filterRows, pinAttention } from "./tracking";

const r = (status: string, issues: string[] | null = null) => ({ status, issues });
const rows = [r("sent"), r("replied"), r("bounced"), r("queued"), r("approved"), r("failed"), r("pending", ["too long"]), r("pending", []), r("pending")];

describe("countRows", () => {
  it("derives the strip", () => {
    expect(countRows(rows)).toEqual({ scheduled: 2, sent: 3, replied: 1, bounced: 1, failed: 1, attention: 1 });
  });
});
describe("filterRows / pinAttention", () => {
  it("filters and pins held rows first", () => {
    expect(filterRows(rows, "replied")).toHaveLength(1);
    expect(filterRows(rows, "sent")).toHaveLength(1);
    expect(filterRows(rows, "scheduled")).toHaveLength(2);
    expect(filterRows(rows, "attention")).toHaveLength(1);
    expect(filterRows(rows, "all")).toHaveLength(9);
    expect(pinAttention(rows)[0].issues).toEqual(["too long"]);
  });
});
describe("abVerdict", () => {
  it("is too early under 30 sends on either side", () => {
    expect(abVerdict({ sent: 11, replied: 1 }, { sent: 11, replied: 5 }).kind).toBe("early");
    expect(abVerdict({ sent: 100, replied: 1 }, { sent: 29, replied: 20 }).kind).toBe("early");
  });
  it("calls no difference under 5 points", () => {
    expect(abVerdict({ sent: 50, replied: 5 }, { sent: 50, replied: 7 }).kind).toBe("tie");
  });
  it("names the leader on enough data", () => {
    expect(abVerdict({ sent: 50, replied: 5 }, { sent: 50, replied: 12 }).kind).toBe("b");
    expect(abVerdict({ sent: 40, replied: 12 }, { sent: 40, replied: 4 }).kind).toBe("a");
  });
});

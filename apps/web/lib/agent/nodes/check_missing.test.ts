import { describe, expect, it, vi } from "vitest";
import { checkMissing, missingLabels } from "./check_missing";

// Seen live: required_fields were "defaulted" to their own names ("first name") and baked into emails, and blocked the chat.
describe("checkMissing", () => {
  const deps = () => ({ db: { getCampaign: vi.fn(async () => ({ sender_facts: {} })), updateCampaign: vi.fn(async () => {}) } });
  const run = (d: ReturnType<typeof deps>, state: object) =>
    checkMissing(d as never)({ senderFacts: { sender_name: "Sam" }, goal: "g", askRounds: 0, skipped: false, campaignId: "c1", ...state } as never);

  it("missing required fields do not interrupt and are never filled with their names", async () => {
    const d = deps();
    const out = await run(d, { template: { required_fields: ["business_name", "deadline"] } });
    expect(out).toEqual({ needsIntake: false });
    expect(d.db.updateCampaign).toHaveBeenCalledWith("c1", { sender_facts: { sender_name: "Sam" } });
  });

  it("does not ask after skip or after one round even with nothing to write about", async () => {
    expect(await run(deps(), { goal: "", senderFacts: {}, skipped: true })).toEqual({ needsIntake: false });
    expect(await run(deps(), { goal: "", senderFacts: {}, askRounds: 1 })).toEqual({ needsIntake: false });
  });

  it("missingLabels: readable, max 3, no recipient fields, only unknown ones", () => {
    const t = { required_fields: ["first_name", "business_name", "offer_deadline", "sender_name", "a", "b"] };
    expect(missingLabels({ template: t, senderFacts: { sender_name: "Sam" } } as never, ["first_name"])).toEqual(["business name", "offer deadline", "a"]);
  });
});

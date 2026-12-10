import { describe, expect, it, vi } from "vitest";
import { checkMissing } from "./check_missing";

// Seen live: the AI-created template listed first_name and personal_line as required fields, so check_missing "defaulted" them to the
// words "first name" / "personal line" and those words were baked into every email.
describe("checkMissing", () => {
  const deps = () => ({
    db: { getCampaign: vi.fn(async () => ({ sender_facts: {} })), updateCampaign: vi.fn(async () => {}) },
  });

  it("never asks for or defaults per-recipient fields", async () => {
    const d = deps();
    const state = { template: { required_fields: ["first_name", "personal_line"] }, senderFacts: {}, askRounds: 0, campaignId: "c1" };
    const out = await checkMissing(d as never)(state as never);
    expect(out).toEqual({ senderFacts: {}, needsIntake: false });
    expect(d.db.updateCampaign).toHaveBeenCalledWith("c1", { sender_facts: {} });
  });

  it("still defaults a genuinely missing sender fact once rounds are used up", async () => {
    const d = deps();
    const state = { template: { required_fields: ["first_name", "cta"] }, senderFacts: {}, askRounds: 2, campaignId: "c1" };
    const out = await checkMissing(d as never)(state as never);
    expect(Object.keys((out as { senderFacts: object }).senderFacts)).toEqual(["cta"]);
  });
});

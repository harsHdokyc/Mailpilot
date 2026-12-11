import { describe, expect, it } from "vitest";
import { createTemplate } from "./create_template";

describe("createTemplate required_fields", () => {
  it("drops recipient fields and keeps at most 3", async () => {
    const raw = { slug: "x", description: "d", required_fields: ["first_name", "a", "b", "personal_line", "c", "d", "e"],
      variant_a: { style: "a", subject: "s", body: "b" }, variant_b: { style: "b", subject: "s", body: "b" }, rules: {} };
    const deps = { models: { smart: { structured: async () => raw } }, db: { insertTemplate: async () => "id1", updateCampaign: async () => {} } };
    const out = await createTemplate(deps as never)({ goal: "", persona: "", senderFacts: {}, instruction: "", userId: "u", campaignId: "c" } as never);
    expect((out as { template: { required_fields: string[] } }).template.required_fields).toEqual(["a", "b", "c"]);
  });
});

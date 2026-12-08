import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Template } from "./index";

describe("seed templates", () => {
  const seeds = JSON.parse(readFileSync(new URL("../../../supabase/seed/templates.json", import.meta.url), "utf8"));
  it("all match the Template schema and contain an opt-out line", () => {
    for (const s of seeds) {
      const t = Template.parse(s);
      expect(t.variant_a.body).toMatch(/reply 'no'/);
      expect(t.variant_b.body).toMatch(/reply 'no'/);
    }
  });
});

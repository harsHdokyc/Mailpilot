import { describe, it, expect } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/settings")).toBe("/settings");
    expect(safeNext("/campaigns/1?tab=a")).toBe("/campaigns/1?tab=a");
  });
  it("blocks external, protocol-relative, backslash and control-char targets", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "evil.com", "", null])
      expect(safeNext(bad as string | null)).toBe("/dashboard");
  });
});

import { describe, expect, it } from "vitest";
import { isServiceCaller } from "../../../../supabase/functions/_shared/auth";

const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role })).replace(/=+$/, "")}.sig`;

describe("isServiceCaller", () => {
  it("accepts the legacy service_role JWT even when the env key is the new sb_ key", () => {
    expect(isServiceCaller(`Bearer ${jwt("service_role")}`, "sb_secret_abcdefghijklmnopqrstuvwxyz0123456")).toBe(true);
  });
  it("accepts the exact env key", () => {
    expect(isServiceCaller("Bearer sb_secret_abc", "sb_secret_abc")).toBe(true);
  });
  it("refuses anon, user, junk and missing tokens", () => {
    for (const h of [`Bearer ${jwt("anon")}`, `Bearer ${jwt("authenticated")}`, "Bearer not-a-jwt", "Bearer a.%%%.c", "", null]) {
      expect(isServiceCaller(h, "sb_secret_abc")).toBe(false);
    }
    expect(isServiceCaller("Bearer ", "")).toBe(false);
  });
});

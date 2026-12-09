import { describe, expect, it } from "vitest";
import { isInvalidGrant, isRateLimit, retryDelaySec } from "../../../../supabase/functions/_shared/send-rules";
import { GmailError } from "../../../../supabase/functions/_shared/gmail";

describe("send-rules", () => {
  it("retryDelaySec", () => {
    expect([1, 2, 3, 4].map(retryDelaySec)).toEqual([120, 600, null, null]);
  });
  it("error classifiers", () => {
    expect(isRateLimit(new GmailError("gmail_429", 429))).toBe(true);
    expect(isRateLimit(new GmailError("gmail_403", 403, "userRateLimitExceeded"))).toBe(true);
    expect(isRateLimit(new Error("gmail_500"))).toBe(false);
    expect(isInvalidGrant(new Error("invalid_grant"))).toBe(true);
    expect(isInvalidGrant(new Error("gmail_401"))).toBe(false);
  });
});

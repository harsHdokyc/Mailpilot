import { describe, expect, it, vi } from "vitest";
import { classify, createLog } from "../../../../supabase/functions/_shared/log";

describe("edge log", () => {
  it("classifies the real cause", () => {
    expect(classify(new Error("invalid_grant"))).toBe("gmail_token_revoked");
    expect(classify(new Error("missing_env_GOOGLE_CLIENT_ID"))).toBe("config_missing");
    expect(classify(Object.assign(new Error("rpc read_send_batch: x"), { code: "42883" }))).toBe("db_missing_table_or_function");
    expect(classify(Object.assign(new Error("gmail_429"), { status: 429 }))).toBe("rate_limited");
    expect(classify(new Error("boom"))).toBe("unknown");
  });

  it("logs the real error as one JSON line, with secrets and emails redacted", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(new Error("gmail_403 for sam@example.com Bearer abcdefghijklmnop"), { status: 403, hint: "check scopes" });
    createLog("sender", "r1")("error", "send.failed", { err, recipientId: "rec1", accessToken: "ya29.secret", body: "hello" });
    const line = JSON.parse(spy.mock.calls[0][0] as string);
    spy.mockRestore();
    expect(line).toMatchObject({ level: "error", scope: "sender", event: "send.failed", runId: "r1", reason: "google_auth", recipientId: "rec1" });
    expect(line.err).toMatchObject({ status: 403, hint: "check scopes" });
    expect(JSON.stringify(line)).not.toMatch(/sam@example|abcdefghijklmnop|ya29|hello/);
  });
});

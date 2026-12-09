import { describe, expect, it, vi, afterEach } from "vitest";
import { sendMessage } from "../../../../supabase/functions/_shared/gmail";

function capture() {
  let raw = "";
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
    raw = Buffer.from(JSON.parse(init.body).raw, "base64url").toString("utf8");
    return { ok: true, json: async () => ({ id: "m", threadId: "t" }) };
  }));
  return () => raw;
}
afterEach(() => vi.unstubAllGlobals());

describe("sendMessage headers", () => {
  it("strips CR/LF from the subject so no extra header can be injected", async () => {
    const get = capture();
    await sendMessage("tok", { from: "me@x.com", to: "a@x.com", subject: "Hi\r\nBcc: evil@x.com", body: "b" });
    const headers = get().split("\r\n\r\n")[0].split("\r\n");
    expect(headers.some((h) => h.toLowerCase().startsWith("bcc:"))).toBe(false);
    expect(headers).toContain("Subject: Hi Bcc: evil@x.com");
  });
  it("rejects a recipient that is not a single plain address", async () => {
    capture();
    for (const bad of ["a@x.com, b@x.com", "a@x.com\r\nBcc: e@x.com", "Name <a@x.com>", "nope"])
      await expect(sendMessage("tok", { from: "me@x.com", to: bad, subject: "s", body: "b" })).rejects.toThrow("bad_recipient");
  });
  it("encodes a non-ASCII subject as RFC 2047 and keeps ASCII as is", async () => {
    const get = capture();
    await sendMessage("tok", { from: "me@x.com", to: "a@x.com", subject: "Café partnership", body: "b" });
    expect(get()).toMatch(/Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=/);
    await sendMessage("tok", { from: "me@x.com", to: "a@x.com", subject: "Plain subject", body: "b" });
    expect(get()).toContain("Subject: Plain subject");
  });
});

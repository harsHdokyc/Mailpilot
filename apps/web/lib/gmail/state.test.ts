import { describe, it, expect } from "vitest";
import { signState, verifyState } from "./state";

const S = "secret-1";
describe("oauth state", () => {
  it("round-trips the user id", () => expect(verifyState(signState("u1", S, 1000), S, 2000)).toBe("u1"));
  it("rejects a wrong secret", () => expect(verifyState(signState("u1", S), "other")).toBeNull());
  it("rejects a tampered payload", () => {
    const [p, sig] = signState("u1", S).split(".");
    const forged = Buffer.from(JSON.stringify({ u: "u2", t: Date.now() })).toString("base64url");
    expect(verifyState(`${forged}.${sig}`, S)).toBeNull();
    expect(p).toBeTruthy();
  });
  it("rejects expired and future states", () => {
    expect(verifyState(signState("u1", S, 0), S, 11 * 60 * 1000)).toBeNull();
    expect(verifyState(signState("u1", S, 5000), S, 1000)).toBeNull();
  });
  it("rejects garbage", () => {
    expect(verifyState(null, S)).toBeNull();
    expect(verifyState("a.b.c", S)).toBeNull();
  });
});

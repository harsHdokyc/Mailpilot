import { describe, it, expect } from "vitest";
import { GMAIL_SCOPE, gmailScopesOnly, hasScope, oauthScopes, parseScopeKeys } from "./scopes";

describe("scopes", () => {
  it("always includes send", () => expect(parseScopeKeys(null)).toEqual(["send"]));
  it("adds read when asked and ignores unknown values", () => {
    expect(parseScopeKeys("read,modify,x")).toEqual(["send", "read"]);
  });
  it("adds openid + email", () => expect(oauthScopes(["send"])).toEqual(["openid", "email", GMAIL_SCOPE.send]));
  it("filters granted scopes to gmail ones", () => {
    const granted = ["openid", "email", GMAIL_SCOPE.send];
    expect(gmailScopesOnly(granted)).toEqual([GMAIL_SCOPE.send]);
    expect(hasScope(granted, "read")).toBe(false);
  });
});

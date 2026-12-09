import { describe, expect, it } from "vitest";
import { fillTemplate, findPlaceholders } from "./placeholders";
import { assignVariants } from "./variants";
import { validateEmail } from "./validate";

const OPT = "If this isn't relevant, reply 'no' and I won't email again.";
const good = { subject: "Web help for Acme", body: `Hi Sam,\n\nI help businesses like Acme with sites.\n\n${OPT}` };

describe("placeholders", () => {
  it("finds and fills", () => {
    expect(findPlaceholders("a {{x}} {{ y }} {{x}}")).toEqual(["x", "y"]);
    expect(fillTemplate("a {{x}} {{y}}", { x: "1" })).toBe("a 1 {{y}}");
  });
});

describe("assignVariants", () => {
  const ids = Array.from({ length: 11 }, (_, i) => `r${i}`);
  it("is deterministic and even", () => {
    const a = assignVariants(ids, "camp-1");
    expect(a).toEqual(assignVariants(ids, "camp-1"));
    const nA = Object.values(a).filter((v) => v === "A").length;
    expect(nA).toBe(6);
    expect(assignVariants(ids, "camp-2")).not.toEqual(a);
  });
});

describe("validateEmail", () => {
  const row = { first_name: "Sam", company: "Acme" };
  it("passes a good email", () => expect(validateEmail({ ...good, row }).ok).toBe(true));
  it("flags bare-domain links and email addresses injected into the body", () => {
    const r = validateEmail({ ...good, body: good.body + "\nSee evil.com or acme.io, mail me at x@evil.com", row });
    expect(r.issues.join()).toContain("too many links");
    expect(r.issues).toContain("email address in body");
  });
  it("flags problems", () => {
    const bad = validateEmail({
      subject: "Re: " + "x".repeat(60),
      body: "Hi Bob,\n\nI help businesses like Globex {{x}} guarantee https://a.com https://b.com",
      row,
      rules: { banned: ["Guarantee"] },
    });
    const s = bad.issues.join("|");
    for (const k of ["leftover", "banned", "opt-out", "subject too long", "Re:", "links", "greeting", "company"]) expect(s).toContain(k);
  });
  it("word limit", () => {
    expect(validateEmail({ ...good, body: "Hi Sam, " + "w ".repeat(130) + OPT, row }).issues.join()).toContain("too long");
  });
  it("Hi there is ok", () => {
    expect(validateEmail({ ...good, body: good.body.replace("Hi Sam", "Hi there"), row }).ok).toBe(true);
  });
});

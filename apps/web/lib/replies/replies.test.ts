import { describe, it, expect } from "vitest";
import {
  bounceRateExceeded, bouncedAddresses, classifyThread, emailOf, isBounceSender, isOptOut,
} from "../../../../supabase/functions/_shared/replies";

const m = (id: string, from: string, snippet = "") => ({ id, from, snippet });

describe("replies", () => {
  it("extracts and lowercases addresses", () => {
    expect(emailOf("Jane Doe <Jane@Example.com>")).toBe("jane@example.com");
    expect(emailOf("a@b.com")).toBe("a@b.com");
  });
  it("detects bounce senders", () => {
    expect(isBounceSender("Mail Delivery Subsystem <mailer-daemon@googlemail.com>")).toBe(true);
    expect(isBounceSender("postmaster@x.com")).toBe(true);
    expect(isBounceSender("jane@x.com")).toBe(false);
  });
  it("detects opt-out phrases", () => {
    for (const t of ["Please UNSUBSCRIBE me", "remove me from this", "Not interested, thanks"]) expect(isOptOut(t)).toBe(true);
    expect(isOptOut("Sounds good, let's talk")).toBe(false);
  });
  it("classifies a thread: own mail only -> nothing", () => {
    expect(classifyThread([m("1", "Me <me@g.com>")], "ME@g.com")).toEqual({});
  });
  it("classifies a reply", () => {
    const r = classifyThread([m("1", "me@g.com"), m("2", "Jane <jane@x.com>", "yes")], "me@g.com");
    expect(r.reply?.id).toBe("2");
    expect(r.bounce).toBeUndefined();
  });
  it("a bounce notice in the thread is a bounce, not a reply", () => {
    const r = classifyThread([m("1", "me@g.com"), m("2", "mailer-daemon@googlemail.com", "Address not found")], "me@g.com");
    expect(r.bounce?.id).toBe("2");
    expect(r.reply).toBeUndefined();
  });
  it("matches bounced addresses from the snippet", () => {
    expect(bouncedAddresses("Delivery to bob@x.com failed", ["ob@x.com"])).toEqual([]); // not a substring match
    expect(bouncedAddresses("Your message to Bob@X.com couldn't be delivered", ["bob@x.com", "amy@x.com"])).toEqual(["bob@x.com"]);
  });
  it("bounce rate over 5% pauses", () => {
    expect(bounceRateExceeded({ sent: 17, replied: 1, bounced: 2 })).toBe(true);
    expect(bounceRateExceeded({ sent: 18, replied: 1, bounced: 1 })).toBe(false); // exactly 5% is not over
    expect(bounceRateExceeded({ sent: 0, replied: 0, bounced: 0 })).toBe(false);
    expect(bounceRateExceeded({ sent: 4, replied: 0, bounced: 1 })).toBe(false); // under 20 sends: no auto-pause
  });
});

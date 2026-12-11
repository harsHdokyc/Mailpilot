import { describe, expect, it } from "vitest";
import { cleanSnippet, initials, ratePct, summarizeCampaign, type RecipientLite } from "./overview";

describe("cleanSnippet", () => {
  it("decodes Gmail's HTML entities", () => {
    expect(cleanSnippet("I&#39;d like &lt;a&gt; &amp; b &quot;x&quot;")).toBe(`I'd like <a> & b "x"`);
  });
  it("cuts the quoted original message", () => {
    expect(cleanSnippet("Yes, I would be interested. On Thu, Dec 10, 2026 at 10:06 PM &lt;me@x.com&gt; wrote: Hi Harsh, I noticed")).toBe("Yes, I would be interested.");
  });
  it("keeps the text when nothing precedes the quote, and returns null when empty", () => {
    expect(cleanSnippet("On Mon, 1 Jan, Sam wrote: hello")).toBe("On Mon, 1 Jan, Sam wrote: hello");
    expect(cleanSnippet(null)).toBeNull();
    expect(cleanSnippet("")).toBeNull();
  });
});

const now = new Date("2026-12-11T07:00:00Z");
const r = (status: string, variant: "A" | "B" | null = "A", send_after: string | null = null): RecipientLite => ({ campaign_id: "c", status, variant, send_after });
const camp = (status: string) => ({ id: "c", name: "Delhi cafes", status, created_at: "2026-12-08T00:00:00Z", daily_limit: 30 });

describe("summarizeCampaign", () => {
  it("counts sent-like statuses and per-variant reply rates", () => {
    const s = summarizeCampaign(camp("sending"), [r("sent", "A"), r("replied", "A"), r("replied", "B"), r("sent", "B"), r("bounced", "B"), r("queued", "A", "2026-12-11T08:00:00Z")], now);
    expect(s).toMatchObject({ total: 6, sent: 5, replied: 2, failed: 1, state: "sending" });
    expect(s.a).toEqual({ sent: 2, replied: 1, pct: 50 });
    expect(s.b).toEqual({ sent: 3, replied: 1, pct: 33.3 });
  });
  it("is scheduled when nothing has been sent and the first send is in the future", () => {
    const s = summarizeCampaign(camp("sending"), [r("queued", "A", "2026-12-14T03:30:00Z"), r("queued", "B", "2026-12-14T03:35:00Z")], now);
    expect(s.state).toBe("scheduled");
    expect(s.startsAt).toBe("2026-12-14T03:30:00Z");
  });
  it("maps draft/ready to draft, keeps paused and done", () => {
    expect(summarizeCampaign(camp("ready"), [], now).state).toBe("draft");
    expect(summarizeCampaign(camp("paused"), [r("sent")], now).state).toBe("paused");
    expect(summarizeCampaign(camp("done"), [r("sent")], now).state).toBe("done");
  });
});

describe("ratePct", () => {
  it("is null with no sends and rounds to one decimal", () => {
    expect(ratePct(0, 0)).toBeNull();
    expect(ratePct(2, 11)).toBe(18.2);
  });
});

describe("initials", () => {
  it("uses the name, else the email", () => {
    expect(initials("Harsh Mehta", "x@y.com")).toBe("HM");
    expect(initials(null, "sam@sam-web.com")).toBe("SA");
  });
});

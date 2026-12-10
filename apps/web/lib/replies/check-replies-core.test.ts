import { describe, it, expect } from "vitest";
import { runCheckReplies, type Deps, type Sent } from "../../../../supabase/functions/_shared/check-replies-core";

const sent = (id: string, email: string, campaignId = "c1"): Sent => ({ id, email, campaignId, threadId: "t-" + id });

function fake(over: Partial<Deps> & { threads?: Record<string, { id: string; from: string; snippet: string }[]>; recipients?: Sent[] }) {
  const log: string[] = [];
  const deps: Deps = {
    usersWithReadAccess: async () => [{ userId: "u1", address: "me@g.com" }],
    listSent: async () => over.recipients ?? [],
    getThread: async (_u, t) => over.threads?.[t] ?? [{ id: "x", from: "me@g.com", snippet: "" }],
    searchBounces: async () => [],
    markReplied: async (r) => void log.push("replied:" + r.email),
    markBounced: async (r) => void log.push("bounced:" + r.email),
    addBlock: async (_u, e) => void log.push("block:" + e),
    campaignCounts: async () => ({ sent: 100, replied: 0, bounced: 0 }),
    pauseCampaign: async (c) => (log.push("pause:" + c), true),
    markBroken: async (u) => void log.push("broken:" + u),
    ...over,
  };
  return { deps, log };
}

describe("runCheckReplies", () => {
  it("marks a reply and stops there", async () => {
    const { deps, log } = fake({
      recipients: [sent("1", "a@x.com")],
      threads: { "t-1": [{ id: "m", from: "me@g.com", snippet: "" }, { id: "r", from: "A <a@x.com>", snippet: "Sounds great" }] },
    });
    const s = await runCheckReplies(deps);
    expect(log).toEqual(["replied:a@x.com"]);
    expect(s.replied).toBe(1);
  });
  it("opt-out reply adds the address to the block list", async () => {
    const { deps, log } = fake({
      recipients: [sent("1", "a@x.com")],
      threads: { "t-1": [{ id: "r", from: "a@x.com", snippet: "Please remove me" }] },
    });
    await runCheckReplies(deps);
    expect(log).toEqual(["replied:a@x.com", "block:a@x.com"]);
  });
  it("threaded bounce -> bounced, not replied", async () => {
    const { deps, log } = fake({
      recipients: [sent("1", "a@x.com")],
      threads: { "t-1": [{ id: "b", from: "mailer-daemon@googlemail.com", snippet: "not found" }] },
    });
    await runCheckReplies(deps);
    expect(log).toEqual(["bounced:a@x.com"]);
  });
  it("unthreaded bounce notice is matched by address", async () => {
    const { deps, log } = fake({
      recipients: [sent("1", "a@x.com"), sent("2", "b@x.com")],
      searchBounces: async () => [{ id: "n", from: "mailer-daemon@googlemail.com", snippet: "couldn't deliver to B@x.com" }],
    });
    const s = await runCheckReplies(deps);
    expect(log).toEqual(["bounced:b@x.com"]);
    expect(s.bounced).toBe(1);
  });
  it("auto-pauses a campaign when bounce rate passes 5%", async () => {
    const { deps, log } = fake({
      recipients: [sent("1", "a@x.com")],
      threads: { "t-1": [{ id: "b", from: "mailer-daemon@googlemail.com", snippet: "" }] },
      campaignCounts: async () => ({ sent: 19, replied: 0, bounced: 2 }),
    });
    const s = await runCheckReplies(deps);
    expect(log).toContain("pause:c1");
    expect(s.paused).toEqual(["c1"]);
  });
  it("invalid_grant marks the connection broken and does not throw", async () => {
    const { deps, log } = fake({
      recipients: [sent("1", "a@x.com")],
      getThread: async () => { throw new Error("invalid_grant"); },
    });
    await runCheckReplies(deps);
    expect(log).toEqual(["broken:u1"]);
  });
  it("other errors skip the user quietly", async () => {
    const { deps, log } = fake({ recipients: [sent("1", "a@x.com")], getThread: async () => { throw new Error("gmail_500"); } });
    await expect(runCheckReplies(deps)).resolves.toBeTruthy();
    expect(log).toEqual([]);
  });
});

// Reply tracking runs every minute: the fast path must only touch threads that received new mail.
describe("fast path (recentInbound)", () => {
  const threads = {
    "t-1": [{ id: "r", from: "A <a@x.com>", snippet: "Sounds great" }],
    "t-2": [{ id: "r2", from: "b@x.com", snippet: "hi" }],
  };
  const two = [sent("1", "a@x.com"), sent("2", "b@x.com")];

  it("only reads threads that got new mail", async () => {
    const read: string[] = [];
    const { deps, log } = fake({ recipients: two, getThread: async (_u, t) => (read.push(t), threads[t as keyof typeof threads]), recentInbound: async () => new Set(["t-1"]) });
    await runCheckReplies(deps);
    expect(read).toEqual(["t-1"]);
    expect(log).toEqual(["replied:a@x.com"]);
  });
  it("a full scan reads every thread and searches bounce notices", async () => {
    const read: string[] = [];
    let searched = 0;
    const { deps } = fake({
      recipients: two, fullScan: true, recentInbound: async () => new Set<string>(),
      getThread: async (_u, t) => (read.push(t), [{ id: "m", from: "me@g.com", snippet: "" }]),
      searchBounces: async () => (searched++, []),
    });
    await runCheckReplies(deps);
    expect(read).toEqual(["t-1", "t-2"]);
    expect(searched).toBe(1);
  });
  it("falls back to reading every thread when the inbound list fails", async () => {
    const read: string[] = [];
    const { deps } = fake({ recipients: two, getThread: async (_u, t) => (read.push(t), [{ id: "m", from: "me@g.com", snippet: "" }]), recentInbound: async () => { throw new Error("gmail_500"); } });
    await runCheckReplies(deps);
    expect(read).toEqual(["t-1", "t-2"]);
  });
  it("invalid_grant from the inbound list marks the connection broken", async () => {
    const { deps, log } = fake({ recipients: two, recentInbound: async () => { throw new Error("invalid_grant"); } });
    await runCheckReplies(deps);
    expect(log).toEqual(["broken:u1"]);
  });
});

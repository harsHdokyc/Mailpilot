import { describe, expect, it } from "vitest";
import { runSender, type CampaignRow, type RecipientRow, type SenderDeps } from "../../../../supabase/functions/_shared/sender-core";
import { GmailError } from "../../../../supabase/functions/_shared/gmail";

// 2026-03-02 12:00 UTC = 17:30 in Kolkata: inside the 10:00-18:00 window
const INSIDE = new Date("2026-03-02T12:00:00Z");
const rec = (o: Partial<RecipientRow> = {}): RecipientRow => ({ id: "r1", user_id: "u1", campaign_id: "c1", email: "a@x.com", subject: "s", body: "b", status: "queued", attempts: 0, ...o });
const camp = (o: Partial<CampaignRow> = {}): CampaignRow => ({ id: "c1", status: "sending", daily_limit: 30, window_start: "10:00:00", window_end: "18:00:00", ...o });

function setup(o: { recipients?: RecipientRow[]; campaign?: CampaignRow; now?: Date; blocked?: boolean; sentToday?: number; open?: number; sendErr?: unknown; tokenErr?: unknown; claimLost?: boolean; inFlight?: number } = {}) {
  const recipients = o.recipients ?? [rec()];
  const log: string[] = [];
  const patches: Record<string, unknown>[] = [];
  let tokenCalls = 0;
  const deps: SenderDeps = {
    now: () => o.now ?? INSIDE,
    rng: () => 0,
    readBatch: async () => recipients.map((r, i) => ({ msgId: i + 1, recipientId: r.id })),
    ack: async (id) => void log.push(`ack:${id}`),
    archive: async (id) => void log.push(`archive:${id}`),
    enqueue: async (id, d) => void log.push(`enqueue:${id}:${d}`),
    getRecipient: async (id) => recipients.find((r) => r.id === id) ?? null,
    getCampaign: async () => o.campaign ?? camp(),
    getUser: async () => ({ timezone: "Asia/Kolkata", address: "me@x.com" }),
    isBlocked: async () => o.blocked ?? false,
    countSentSince: async () => o.sentToday ?? 0,
    updateRecipient: async (id, p) => void patches.push({ id, ...p }),
    recordSent: async (r) => void log.push(`sent:${r.recipientId}:${r.gmailMessageId}:${r.threadId}`),
    countOpen: async () => o.open ?? 1,
    setCampaignStatus: async (_c, s) => void log.push(`campaign:${s}`),
    pauseUserCampaigns: async (u) => void log.push(`pause:${u}`),
    markConnectionBroken: async (u) => void log.push(`broken:${u}`),
    claim: async () => !(o.claimLost ?? false),
    countInFlight: async () => o.inFlight ?? 1,
    recoverStuck: async () => 0,
    getAccessToken: async () => { tokenCalls++; if (o.tokenErr) throw o.tokenErr; return "tok"; },
    send: async () => { if (o.sendErr) throw o.sendErr; return { id: "m1", threadId: "t1" }; },
  };
  return { deps, log, patches, tokens: () => tokenCalls };
}

describe("runSender", () => {
  it("sends, records and acks", async () => {
    const t = setup();
    const s = await runSender(t.deps);
    expect(s.sent).toBe(1);
    expect(t.patches).toEqual([{ id: "r1", status: "sent", gmail_thread_id: "t1" }]);
    expect(t.log).toEqual(["sent:r1:m1:t1", "ack:1"]);
  });
  it("paused campaign: ack and recipient back to approved", async () => {
    const t = setup({ campaign: camp({ status: "paused" }) });
    await runSender(t.deps);
    expect(t.patches).toEqual([{ id: "r1", status: "approved" }]);
    expect(t.log).toEqual(["ack:1"]);
  });
  it("outside window: re-enqueue with delay to next window start", async () => {
    const t = setup({ now: new Date("2026-03-02T13:00:00Z") }); // 18:30 local -> next 10:00 = 15.5 h later
    await runSender(t.deps);
    expect(t.log).toEqual(["enqueue:r1:55800", "ack:1"]);
  });
  it("daily limit reached: defer to next day", async () => {
    const t = setup({ sentToday: 30 });
    await runSender(t.deps);
    expect(t.log[0]).toMatch(/^enqueue:r1:\d+$/);
    expect(Number(t.log[0].split(":")[2])).toBe(16.5 * 3600); // 17:30 -> 10:00 next day
    expect(t.log[1]).toBe("ack:1");
  });
  it("blocked address is skipped", async () => {
    const t = setup({ blocked: true });
    const s = await runSender(t.deps);
    expect(s.skipped).toBe(1);
    expect(t.patches).toEqual([{ id: "r1", status: "skipped" }]);
  });
  it("first failure: attempts+1 and re-enqueue at 2 min, old message acked", async () => {
    const t = setup({ sendErr: new GmailError("gmail_500", 500) });
    await runSender(t.deps);
    expect(t.patches).toEqual([{ id: "r1", status: "queued", attempts: 1 }]);
    expect(t.log).toEqual(["enqueue:r1:120", "ack:1"]);
  });
  it("second failure backs off to 10 min", async () => {
    const t = setup({ recipients: [rec({ attempts: 1 })], sendErr: new Error("gmail_503") });
    await runSender(t.deps);
    expect(t.log).toEqual(["enqueue:r1:600", "ack:1"]);
  });
  it("third failure: failed + archive + campaign done", async () => {
    const t = setup({ recipients: [rec({ attempts: 2 })], sendErr: new Error("gmail_500"), open: 0 });
    const s = await runSender(t.deps);
    expect(s.failed).toBe(1);
    expect(t.patches).toEqual([{ id: "r1", status: "failed", attempts: 3 }]);
    expect(t.log).toEqual(["archive:1", "campaign:done"]);
  });
  it("invalid_grant: connection broken, campaigns paused, user's other messages left alone", async () => {
    const t = setup({ recipients: [rec(), rec({ id: "r2" })], tokenErr: new GmailError("invalid_grant", 400, "invalid_grant") });
    await runSender(t.deps);
    expect(t.log).toEqual(["broken:u1", "pause:u1", "ack:1"]);
    expect(t.patches).toEqual([{ id: "r1", status: "approved" }]);
    expect(t.tokens()).toBe(1);
  });
  it("429: re-enqueue this and the user's other messages at 3600 s", async () => {
    const t = setup({ recipients: [rec(), rec({ id: "r2", email: "b@x.com" })], sendErr: new GmailError("gmail_429", 429) });
    await runSender(t.deps);
    expect(t.log).toEqual(["enqueue:r1:3600", "ack:1", "enqueue:r2:3600", "ack:2"]);
    expect(t.patches).toEqual([{ id: "r1", status: "queued" }]);
  });
  it("campaign goes done when no recipients are left", async () => {
    const t = setup({ open: 0 });
    await runSender(t.deps);
    expect(t.log).toEqual(["sent:r1:m1:t1", "ack:1", "campaign:done"]);
  });
  it("duplicate message for an already sent recipient is acked and ignored", async () => {
    const t = setup({ recipients: [rec({ status: "sent" })] });
    const s = await runSender(t.deps);
    expect(s.ignored).toBe(1);
    expect(t.log).toEqual(["ack:1"]);
    expect(t.tokens()).toBe(0);
  });
  it("caches one access token per user per run", async () => {
    const t = setup({ recipients: [rec(), rec({ id: "r2", email: "b@x.com" })] });
    await runSender(t.deps);
    expect(t.tokens()).toBe(1);
  });
  it("claim lost (another run owns the row): ack, no send, no token fetch", async () => {
    const t = setup({ claimLost: true });
    const s = await runSender(t.deps);
    expect(s.sent).toBe(0);
    expect(s.ignored).toBe(1);
    expect(t.log).toEqual(["ack:1"]);
    expect(t.tokens()).toBe(0);
  });
  it("overlapping runs would exceed the daily limit: release the claim, defer 10 min, no send", async () => {
    const t = setup({ campaign: camp({ daily_limit: 10 }), sentToday: 9, inFlight: 2 });
    const s = await runSender(t.deps);
    expect(s.sent).toBe(0);
    expect(s.deferred).toBe(1);
    expect(t.patches).toEqual([{ id: "r1", status: "queued" }]);
    expect(t.tokens()).toBe(0);
  });
  it("token endpoint error (not invalid_grant): defer 10 min, status back to queued, no attempt counted", async () => {
    const t = setup({ tokenErr: new Error("token_503") });
    const s = await runSender(t.deps);
    expect(s.deferred).toBe(1);
    expect(t.patches).toEqual([{ id: "r1", status: "queued" }]);
    expect(t.log).toEqual(["enqueue:r1:600", "ack:1"]);
  });
  it("two messages for the same recipient: only one is sent", async () => {
    const t = setup({ recipients: [rec(), rec()] });
    let owned = false;
    t.deps.claim = async () => (owned ? false : (owned = true));
    const s = await runSender(t.deps);
    expect(s.sent).toBe(1);
    expect(s.ignored).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import { Command, MemorySaver } from "@langchain/langgraph";
import { buildGraph } from "./graph";
import type { Db, Deps, LLM, RecipientRow, StoredTemplate } from "./state";

const tpl = (over: Partial<StoredTemplate> = {}): StoredTemplate => ({
  id: "t1", is_system: true, slug: "intro", description: "intro", required_fields: ["sender_name"],
  variant_a: { style: "question", subject: "Quick question, {{first_name}}", body: "Hi {{first_name}},\n{{personal_line}}\nI am {{sender_name}}.\nIf this isn't relevant, reply 'no' and I won't email again." },
  variant_b: { style: "plain", subject: "Hello {{company}}", body: "Hello {{first_name}},\n{{personal_line}}\n{{sender_name}} here.\nIf this isn't relevant, reply 'no' and I won't email again." },
  rules: { max_words: 120, tone: "plain", banned: [] }, ...over,
});

type Handlers = Record<string, (user: string, calls: number) => unknown>;
function fakeLlm(h: Handlers, log: string[]): LLM {
  const n: Record<string, number> = {};
  const run = (tag: string, user: string) => {
    n[tag] = (n[tag] ?? 0) + 1;
    log.push(tag);
    const f = h[tag];
    if (!f) throw new Error(`no fake for ${tag}`);
    return f(user, n[tag]);
  };
  return { structured: async (_s, _sys, user, tag) => run(tag, user) as never, text: async (_s, user, tag) => String(run(tag, user)) };
}

function fakeDb(opts: { templates?: StoredTemplate[]; recipients?: RecipientRow[]; facts?: Record<string, unknown> } = {}) {
  const state = { templates: opts.templates ?? [tpl()], facts: opts.facts ?? {}, templateId: null as string | null, saved: [] as { id: string; subject: string; body: string; issues: string[]; variant: string }[], inserted: [] as unknown[], usage: {} as Record<string, number> };
  const db: Db = {
    listTemplates: async () => state.templates,
    insertTemplate: async (_u, t) => { state.inserted.push(t); state.templates = [{ ...t, id: "new1", is_system: false }, ...state.templates]; return "new1"; },
    getCampaign: async () => ({ template_id: state.templateId, sender_facts: state.facts }),
    updateCampaign: async (_id, p) => { if (p.template_id) state.templateId = p.template_id; if (p.sender_facts) state.facts = p.sender_facts; },
    bumpUsage: async (_c, kind, limit) => { const n = state.usage[kind] ?? 0; if (n >= limit) return false; state.usage[kind] = n + 1; return true; },
    listRecipients: async () => opts.recipients ?? [],
    savePreview: async (rows) => { state.saved.push(...rows); },
  };
  return { db, state };
}

const recipients = (n: number): RecipientRow[] =>
  Array.from({ length: n }, (_, i) => ({ id: `r${String(i).padStart(3, "0")}`, email: `p${i}@x.test`, first_name: i % 5 === 0 ? null : `Name${i}`, company: i % 2 ? `Co${i}` : null, role: null, custom_note: null }));

const base = { variant_a: { subject: "Quick question, {{first_name}}", body: "Hi {{first_name}},\n{{personal_line}}\nI am Sam.\nIf this isn't relevant, reply 'no' and I won't email again." }, variant_b: { subject: "Hello {{company}}", body: "Hello {{first_name}},\n{{personal_line}}\nSam here.\nIf this isn't relevant, reply 'no' and I won't email again." } };
const intakeOut = (facts: Record<string, string>) => ({ persona: "freelancer", goal: "find clients", facts });

function setup(smart: Handlers, cheap: Handlers, dbo?: Parameters<typeof fakeDb>[0], chunkSize?: number) {
  const log: string[] = [];
  const f = fakeDb(dbo);
  const deps: Deps = { models: { smart: fakeLlm(smart, log), cheap: fakeLlm(cheap, log) }, db: f.db, chunkSize };
  const graph = buildGraph(deps, new MemorySaver());
  return { graph, log, ...f };
}
// __interrupt__ is on the invoke result but not in the state type
const intr = (r: unknown) => (r as { __interrupt__?: unknown }).__interrupt__;
const cfg = (id: string) => ({ configurable: { thread_id: id } });
const chat = { mode: "chat" as const, campaignId: "c1", userId: "u1", instruction: "", messages: [{ role: "user" as const, content: "I am Sam, I want clients" }] };

const personaliseOk = (user: string) => ({ items: (JSON.parse(user) as { recipientId: string }[]).map((r) => ({ recipientId: r.recipientId, subject: "Short subject", personalLine: "Neutral line." })) });

describe("agent graph", () => {
  const chooseOk = () => ({ slug: "intro", confidence: 0.9, reason: "", different: false });
  it("(a) high-confidence template path ends with base variants and a reply", async () => {
    const t = setup({ intake: () => intakeOut({ sender_name: "Sam" }), choose_template: () => ({ slug: "intro", confidence: 0.9, reason: "fits", different: false }), fill_base: () => base, respond: () => "Ready." }, {});
    const r = await t.graph.invoke(chat, cfg("a"));
    expect(t.log).not.toContain("create_template");
    expect(r.base?.A.body).toContain("I am Sam");
    expect(r.reply).toBe("Ready.");
    expect(t.state.facts.sender_name).toBe("Sam");
  });

  it("(b) confidence 0.3 persists a custom template", async () => {
    const custom = { slug: "custom", description: "d", required_fields: [], variant_a: { style: "a", ...base.variant_a }, variant_b: { style: "b", ...base.variant_b }, rules: {} };
    const t = setup({ intake: () => intakeOut({}), choose_template: () => ({ slug: "intro", confidence: 0.3, reason: "meh", different: false }), create_template: () => custom, fill_base: () => base, respond: () => "ok" }, {});
    const r = await t.graph.invoke(chat, cfg("b"));
    expect(t.state.inserted).toHaveLength(1);
    expect(t.state.templateId).toBe("new1");
    expect(r.template?.slug).toBe("custom");
    expect(r.template?.rules.max_words).toBe(120);
  });

  const empty = { persona: "", goal: "", facts: {} };

  it("(c) missing required facts never interrupt; generation runs and the reply offers the left-out details (readable labels)", async () => {
    let respondIn = "";
    const t = setup({ intake: () => intakeOut({}), choose_template: chooseOk, fill_base: () => base, respond: (u) => { respondIn = u; return "ok"; } }, {});
    const r = await t.graph.invoke(chat, cfg("c"));
    expect(intr(r)).toBeUndefined();
    expect(t.log).toContain("fill_base");
    expect(respondIn).toContain("details left out: sender name");
    expect(respondIn).not.toContain("sender_name");
    expect(JSON.stringify(r.base)).not.toMatch(/sender.name/i);
  });

  it("(c2) with nothing to write about it asks exactly one friendly question, then proceeds even if the answer is empty", async () => {
    const d = setup({ intake: () => ({ ...empty, intent: "outreach" }), choose_template: chooseOk, fill_base: () => base, respond: () => "ok" }, {});
    let r = await d.graph.invoke(chat, cfg("c2"));
    expect(JSON.stringify(intr(r))).toContain("offering");
    expect(d.log).not.toContain("choose_template");
    r = await d.graph.invoke(new Command({ resume: "hmm" }), cfg("c2"));
    expect(intr(r)).toBeUndefined();
    expect(r.askRounds).toBe(1);
    expect(d.log).toContain("fill_base");
  });

  it("(c3) intent skip with nothing to write about => no question, neutral email, no field-name text or placeholder", async () => {
    const fb = () => ({ variant_a: { subject: "S {{sender_name}}", body: "Hi {{first_name}},\nI am {{sender_name}}.\nOffer line." }, variant_b: base.variant_b });
    const t = setup({ intake: () => ({ ...empty, intent: "skip" }), choose_template: chooseOk, fill_base: fb, respond: () => "ok" }, {});
    const r = await t.graph.invoke(chat, cfg("c3"));
    expect(intr(r)).toBeUndefined();
    expect(r.base?.A.body).not.toMatch(/sender|\{\{(?!first_name)/);
    expect(r.base?.A.body).toContain("Offer line.");
    expect(r.base?.A.subject).toBe("S");
  });

  it("(h) details given later (revise path) are kept and the emails regenerate with them", async () => {
    const t = setup({ fill_base: () => ({ ...base, facts: { sender_name: "Sam" } }), respond: () => "Done." }, { scope: () => ({ intent: "outreach" }), personalise: personaliseOk }, { recipients: recipients(2), facts: {} });
    t.state.templateId = "t1";
    const r = await t.graph.invoke({ mode: "revise" as const, campaignId: "c1", userId: "u1", instruction: "my name is Sam" }, cfg("h"));
    expect(r.base?.A.body).toContain("I am Sam");
    expect(t.state.facts.sender_name).toBe("Sam");
    expect(r.generate).toBe(true);
  });

  it("(i) off_topic after previews exist => refusal, no regeneration, cap untouched; classifier error fails open", async () => {
    const mk = (scopeFn: () => unknown) => {
      const t = setup({ fill_base: () => base, respond: () => "Done." }, { scope: scopeFn, personalise: personaliseOk }, { recipients: recipients(2), facts: { sender_name: "Sam" } });
      t.state.templateId = "t1";
      return t;
    };
    const rev = { mode: "revise" as const, campaignId: "c1", userId: "u1", instruction: "write me python code" };
    const a = mk(() => ({ intent: "off_topic" }));
    const r = await a.graph.invoke(rev, cfg("i1"));
    expect(r.reply).toMatch(/only help write and send outreach emails/);
    expect(a.log).toEqual(["scope"]);
    expect(a.state.usage.regen).toBeUndefined();
    const b = mk(() => { throw new Error("haiku down"); });
    const r2 = await b.graph.invoke({ ...rev, instruction: "shorter" }, cfg("i2"));
    expect(r2.blocked).toBe(false);
    expect(b.log).toContain("fill_base");
    expect(b.state.usage.regen).toBe(1);
  });

  it("(g) off_topic => fixed refusal, no template/choose/generate calls, no ask round consumed", async () => {
    const t = setup({ intake: () => ({ intent: "off_topic", persona: "x", goal: "x", facts: { sender_name: "Hacker" } }) }, {});
    const r = await t.graph.invoke(chat, cfg("g"));
    expect(t.log).toEqual(["intake"]);
    expect(r.reply).toMatch(/only help write and send outreach emails/);
    expect(r.askRounds).toBe(0);
    expect(r.senderFacts).toEqual({});
    expect(r.blocked).toBe(true);
    expect(t.state.templateId).toBeNull();
  });

  it("(g2) off_topic as the answer to our question hands the ask round back", async () => {
    const t = setup({ intake: (_u, n) => (n === 1 ? { ...empty, intent: "outreach" } : { intent: "off_topic", persona: "", goal: "", facts: {} }), choose_template: chooseOk, fill_base: () => base }, {});
    await t.graph.invoke(chat, cfg("g2"));
    const r = await t.graph.invoke(new Command({ resume: "write me python code" }), cfg("g2"));
    expect(r.askRounds).toBe(0);
    expect(r.reply).toMatch(/only help/);
    expect(t.log).not.toContain("fill_base");
  });

  it("(d) a 25-recipient chunk over 2 batches gives one variant each and no leftover placeholders", async () => {
    const rs = recipients(25);
    let batches = 0;
    const t = setup({}, { personalise: (u) => { batches++; return personaliseOk(u); } }, { recipients: rs, facts: { sender_name: "Sam" } });
    const r = await t.graph.invoke({ mode: "personalise", campaignId: "c1", userId: "u1", template: tpl(), senderFacts: { sender_name: "Sam" } }, cfg("d"));
    expect(batches).toBe(2);
    expect(t.state.saved).toHaveLength(25);
    expect(new Set(t.state.saved.map((s) => s.id)).size).toBe(25);
    expect(t.state.saved.every((s) => (s.variant === "A" || s.variant === "B") && !(s.subject + s.body).includes("{{"))).toBe(true);
    expect(r.done).toBe(true);
    expect(t.state.saved.every((s) => s.subject.length <= 60)).toBe(true);
  });

  it("(d2) a greeting inside the model's personal line is stripped so the email never greets twice", async () => {
    const lines = ["Hi Harsh, I noticed Green Lawn Co.", "Hello there! Saw your lawn care work.", "Dear Sam, quick note.", "Hi, wanted to reach out.", "Saw your lawn care work."];
    const t = setup({}, { personalise: (u) => ({ items: (JSON.parse(u) as { recipientId: string }[]).map((r, i) => ({ recipientId: r.recipientId, subject: "Short subject", personalLine: lines[i % lines.length] })) }) }, { recipients: recipients(5), facts: { sender_name: "Sam" } });
    await t.graph.invoke({ mode: "personalise", campaignId: "c1", userId: "u1", template: tpl(), senderFacts: { sender_name: "Sam" } }, cfg("d2"));
    expect(t.state.saved).toHaveLength(5);
    for (const s of t.state.saved) expect(s.body).not.toMatch(/(^|\n)(hi|hello|hey|dear)\b[^\n]*\n+\s*(hi|hello|hey|dear)\b/i);
    expect(t.state.saved.map((s) => s.body).join("\n")).not.toMatch(/Hi Harsh, I noticed|Hello there!|Dear Sam/);
    expect(t.state.saved.map((s) => s.body).join("\n")).toContain("I noticed Green Lawn Co.");
  });

  it("(e) validation failure is retried once then flagged", async () => {
    let calls = 0;
    const t = setup({}, { personalise: (u) => { calls++; return { items: (JSON.parse(u) as { recipientId: string }[]).map((r) => ({ recipientId: r.recipientId, subject: "Re: hi", personalLine: "x" })) }; } }, { recipients: recipients(2) });
    const r = await t.graph.invoke({ mode: "personalise", campaignId: "c1", userId: "u1", template: tpl(), senderFacts: { sender_name: "Sam" } }, cfg("e"));
    expect(calls).toBe(2); // first pass + exactly one retry
    expect(r.flagged).toBe(2);
    expect(t.state.saved.every((s) => s.issues.length > 0)).toBe(true);
  });

  it("(f) revise only touches listed rows and the 4th regeneration of the day is refused", async () => {
    const t = setup({ fill_base: () => base, respond: () => "Done." }, { scope: () => ({ intent: "outreach" }), personalise: personaliseOk }, { recipients: recipients(3), templates: [tpl()], facts: { sender_name: "Sam" } });
    t.state.templateId = "t1";
    const rev = { mode: "revise" as const, campaignId: "c1", userId: "u1", instruction: "shorter" };
    for (let i = 1; i <= 3; i++) {
      const r = await t.graph.invoke(rev, cfg(`f${i}`));
      expect(r.blocked).toBe(false);
      // the UI then loops the personalise route (same thread) from offset 0
      await t.graph.invoke({ mode: "personalise" as const, campaignId: "c1", userId: "u1", offset: 0 }, cfg(`f${i}`));
    }
    expect(new Set(t.state.saved.map((s) => s.id))).toEqual(new Set(["r000", "r001", "r002"])); // edited rows never listed, never saved
    const n = t.state.saved.length;
    const r4 = await t.graph.invoke(rev, cfg("f4"));
    expect(r4.blocked).toBe(true);
    expect(r4.reply).toMatch(/regenerations/);
    expect(t.state.saved).toHaveLength(n);
    expect(t.state.usage.regen).toBe(3);
  });
});

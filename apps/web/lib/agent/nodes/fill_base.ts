import { findPlaceholders, fillTemplate } from "@mailpilot/shared";
import { BASE, RECIPIENT_FIELDS, RULES } from "../prompts";
import { BaseVariants } from "../schemas";
import type { AgentState, AgentUpdate, BaseText, Deps, StoredTemplate } from "../state";

// Template and facts come from state; when state is gone (new thread, revise) reload from the campaign.
export async function loadCtx(deps: Deps, state: AgentState) {
  let template: StoredTemplate | null = state.template;
  let facts = state.senderFacts;
  if (!template || !Object.keys(facts).length) {
    const c = await deps.db.getCampaign(state.campaignId);
    if (!template && c.template_id) template = (await deps.db.listTemplates(state.userId)).find((t) => t.id === c.template_id) ?? null;
    if (!Object.keys(facts).length) {
      facts = Object.fromEntries(Object.entries(c.sender_facts).filter(([, v]) => typeof v === "string")) as Record<string, string>;
    }
  }
  return { template, facts };
}

const unfilled = (s: string) => findPlaceholders(s).filter((k) => !RECIPIENT_FIELDS.includes(k));

// Fill sender facts; a body line that still holds an unknown sender placeholder is dropped, in a subject the token is removed.
// Keeps the email natural and sendable instead of leaving "{{business_name}}" for the validator to hold.
export function fillSender(text: string, facts: Record<string, string>, kind: "subject" | "body"): string {
  const filled = fillTemplate(text, facts);
  if (kind === "subject") return fillTemplate(filled, Object.fromEntries(unfilled(filled).map((k) => [k, ""]))).replace(/\s{2,}/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
  return filled.split("\n").filter((l) => !unfilled(l).length).join("\n").replace(/\n{3,}/g, "\n\n");
}

// Base text straight from the template, no LLM (fallback when no base is in state).
export const templateBase = (t: StoredTemplate, facts: Record<string, string>): BaseText => ({
  A: { subject: fillSender(t.variant_a.subject, facts, "subject"), body: fillSender(t.variant_a.body, facts, "body") },
  B: { subject: fillSender(t.variant_b.subject, facts, "subject"), body: fillSender(t.variant_b.body, facts, "body") },
});

export const fillBase = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const ctx = await loadCtx(deps, state);
  const { template } = ctx;
  let facts = ctx.facts;
  if (!template) throw new Error("no template for campaign");
  const user = [
    `Facts: ${JSON.stringify(facts)} (anything not listed is unknown: leave it out)`,
    `Persona: ${state.persona || "none"}\nGoal: ${state.goal || "none"}`,
    `Instruction: ${state.instruction || "none"}`,
    `Rules: ${JSON.stringify(template.rules)}`,
    `Variant A (${template.variant_a.style}): ${template.variant_a.subject}\n${template.variant_a.body}`,
    `Variant B (${template.variant_b.style}): ${template.variant_b.subject}\n${template.variant_b.body}`,
  ].join("\n\n");
  const out = await deps.models.smart.structured(BaseVariants, `${RULES}\n${BASE}`, user, "fill_base");
  // details the user gave later (revise path has no intake): keep them for this and future regenerations
  const added = Object.fromEntries(Object.entries(out.facts ?? {}).filter(([k, v]) => v.trim() && !RECIPIENT_FIELDS.includes(k) && facts[k] !== v));
  if (Object.keys(added).length) {
    facts = { ...facts, ...added };
    const c = await deps.db.getCampaign(state.campaignId);
    await deps.db.updateCampaign(state.campaignId, { sender_facts: { ...c.sender_facts, ...added } });
  }
  const fix = (v: { subject: string; body: string }) => ({ subject: fillSender(v.subject, facts, "subject"), body: fillSender(v.body, facts, "body") });
  return { template, senderFacts: facts, base: { A: fix(out.variant_a), B: fix(out.variant_b) }, generate: true };
};

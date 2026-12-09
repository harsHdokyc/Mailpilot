import { fillTemplate } from "@mailpilot/shared";
import { BASE, RULES } from "../prompts";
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

// Base text straight from the template, no LLM (fallback when no base is in state).
export const templateBase = (t: StoredTemplate, facts: Record<string, string>): BaseText => ({
  A: { subject: fillTemplate(t.variant_a.subject, facts), body: fillTemplate(t.variant_a.body, facts) },
  B: { subject: fillTemplate(t.variant_b.subject, facts), body: fillTemplate(t.variant_b.body, facts) },
});

export const fillBase = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const { template, facts } = await loadCtx(deps, state);
  if (!template) throw new Error("no template for campaign");
  const user = [
    `Facts: ${JSON.stringify(facts)}`,
    `Instruction: ${state.instruction || "none"}`,
    `Rules: ${JSON.stringify(template.rules)}`,
    `Variant A (${template.variant_a.style}): ${template.variant_a.subject}\n${template.variant_a.body}`,
    `Variant B (${template.variant_b.style}): ${template.variant_b.subject}\n${template.variant_b.body}`,
  ].join("\n\n");
  const out = await deps.models.smart.structured(BaseVariants, `${RULES}\n${BASE}`, user, "fill_base");
  const fix = (v: { subject: string; body: string }) => ({ subject: fillTemplate(v.subject, facts), body: fillTemplate(v.body, facts) });
  return { template, senderFacts: facts, base: { A: fix(out.variant_a), B: fix(out.variant_b) }, generate: true };
};

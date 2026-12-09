import { CHOOSE, RULES } from "../prompts";
import { TemplateChoice } from "../schemas";
import type { AgentState, AgentUpdate, Deps } from "../state";

// Picks a template (user's own first, then system). Skips when one is already chosen, so the
// intake loop after a missing-facts answer does not re-choose.
export const chooseTemplate = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  if (state.template) return {};
  const list = await deps.db.listTemplates(state.userId);
  const menu = list.map((t) => `${t.slug}: ${t.description}`).join("\n");
  const user = `Goal: ${state.goal}\nPersona: ${state.persona}\nInstruction: ${state.instruction}\nTemplates:\n${menu}`;
  const c = await deps.models.smart.structured(TemplateChoice, `${RULES}\n${CHOOSE}`, user, "choose_template");
  const found = list.find((t) => t.slug === c.slug) ?? null;
  return { template: found, confidence: found ? c.confidence : 0, different: c.different };
};

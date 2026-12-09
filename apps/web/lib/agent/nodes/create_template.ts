import { Template } from "@mailpilot/shared";
import { CREATE, RULES } from "../prompts";
import { CreateTemplateOut } from "../schemas";
import type { AgentState, AgentUpdate, Deps } from "../state";

// Runs when no template fits (confidence < 0.6) or the user wants something different.
export const createTemplate = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const user = `Goal: ${state.goal}\nPersona: ${state.persona}\nFacts: ${JSON.stringify(state.senderFacts)}\nInstruction: ${state.instruction}`;
  const raw = await deps.models.smart.structured(CreateTemplateOut, `${RULES}\n${CREATE}`, user, "create_template");
  const t = Template.parse(raw); // applies rule defaults
  const id = await deps.db.insertTemplate(state.userId, t);
  await deps.db.updateCampaign(state.campaignId, { template_id: id });
  return { template: { ...t, id, is_system: false }, confidence: 1, different: false };
};

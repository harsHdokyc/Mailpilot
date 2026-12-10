import { Template } from "@mailpilot/shared";
import { CREATE, RECIPIENT_FIELDS, RULES } from "../prompts";
import { CreateTemplateOut } from "../schemas";
import type { AgentState, AgentUpdate, Deps } from "../state";

// Runs when no template fits (confidence < 0.6) or the user wants something different.
export const createTemplate = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const user = `Goal: ${state.goal}\nPersona: ${state.persona}\nFacts: ${JSON.stringify(state.senderFacts)}\nInstruction: ${state.instruction}`;
  const raw = await deps.models.smart.structured(CreateTemplateOut, `${RULES}\n${CREATE}`, user, "create_template");
  // the model sometimes lists first_name/personal_line as required; those are per-recipient, not sender facts
  const t = Template.parse({ ...raw, required_fields: raw.required_fields.filter((k) => !RECIPIENT_FIELDS.includes(k)) }); // applies rule defaults
  const id = await deps.db.insertTemplate(state.userId, t);
  await deps.db.updateCampaign(state.campaignId, { template_id: id });
  return { template: { ...t, id, is_system: false }, confidence: 1, different: false };
};

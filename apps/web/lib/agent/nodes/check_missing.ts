import { interrupt } from "@langchain/langgraph";
import { DEFAULTS, RECIPIENT_FIELDS } from "../prompts";
import type { AgentState, AgentUpdate, Deps } from "../state";

export const MAX_ASK_ROUNDS = 2;

// Calls interrupt() at most once per invocation, before any other await, so a resume replays nothing.
// The graph routes back to intake when needsIntake is true.
export const checkMissing = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  // also covers templates saved before the create_template filter existed
  const need = (state.template?.required_fields ?? []).filter((k) => !RECIPIENT_FIELDS.includes(k));
  const missing = need.filter((k) => !state.senderFacts[k]?.trim());
  if (missing.length && state.askRounds < MAX_ASK_ROUNDS) {
    const answer = interrupt(`I still need: ${missing.join(", ")}. Can you tell me?`);
    return { messages: [{ role: "user", content: String(answer) }], askRounds: state.askRounds + 1, needsIntake: true };
  }
  // Complete, or out of rounds: fill sensible defaults, then persist the facts.
  const facts = { ...state.senderFacts };
  for (const k of missing) facts[k] = DEFAULTS[k] ?? k.replace(/_/g, " ");
  const c = await deps.db.getCampaign(state.campaignId);
  await deps.db.updateCampaign(state.campaignId, { sender_facts: { ...c.sender_facts, ...facts } });
  return { senderFacts: facts, needsIntake: false };
};

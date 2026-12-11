import { interrupt } from "@langchain/langgraph";
import type { AgentState, AgentUpdate, Deps } from "../state";

const MAX_ASK_ROUNDS = 1;
export const ASK_WHAT = "What are you offering, and to whom?";

// required_fields never block: missing sender facts are left out of the email and offered as "nice to have" afterwards.
// The only question: there is nothing to write about at all (no goal, no facts), asked once per thread and never after "skip".
// interrupt() is called at most once per invocation, before any other await, so a resume replays nothing.
export const checkMissing = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const nothing = !state.goal.trim() && !Object.values(state.senderFacts).some((v) => v.trim());
  if (nothing && !state.skipped && state.askRounds < MAX_ASK_ROUNDS) {
    const answer = interrupt(ASK_WHAT);
    return { messages: [{ role: "user", content: String(answer) }], askRounds: state.askRounds + 1, needsIntake: true };
  }
  if (Object.keys(state.senderFacts).length) {
    const c = await deps.db.getCampaign(state.campaignId);
    await deps.db.updateCampaign(state.campaignId, { sender_facts: { ...c.sender_facts, ...state.senderFacts } });
  }
  return { needsIntake: false };
};

// Template fields still unknown, as readable labels (max 3): the "nice to have" details.
export const missingLabels = (state: Pick<AgentState, "template" | "senderFacts">, recipientFields: string[]): string[] =>
  (state.template?.required_fields ?? [])
    .filter((k) => !recipientFields.includes(k) && !state.senderFacts[k]?.trim())
    .slice(0, 3)
    .map((k) => k.replace(/_/g, " "));

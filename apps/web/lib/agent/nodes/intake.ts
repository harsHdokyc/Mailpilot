import { INTAKE, RULES } from "../prompts";
import { IntakeOut } from "../schemas";
import type { AgentState, AgentUpdate, Deps } from "../state";

// Extracts sender facts, persona and goal from the whole chat; new facts override old ones.
export const intake = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const chat = state.messages.map((m) => `${m.role}: ${m.content}`).join("\n") || `user: ${state.instruction}`;
  const want = state.template?.required_fields.length ? `\nFields wanted: ${state.template.required_fields.join(", ")}` : "";
  const out = await deps.models.smart.structured(IntakeOut, `${RULES}\n${INTAKE}`, chat + want, "intake");
  return {
    senderFacts: { ...state.senderFacts, ...out.facts },
    persona: out.persona || state.persona,
    goal: out.goal || state.goal,
    needsIntake: false,
  };
};

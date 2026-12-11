import { INTAKE, OFF_TOPIC_REPLY, RULES } from "../prompts";
import { IntakeOut } from "../schemas";
import type { AgentState, AgentUpdate, Deps } from "../state";

// Extracts sender facts, persona and goal from the whole chat; new facts override old ones.
// Also classifies the latest message: off_topic gets a fixed refusal, no state change, and the graph ends.
export const intake = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const chat = state.messages.map((m) => `${m.role}: ${m.content}`).join("\n") || `user: ${state.instruction}`;
  const latest = state.messages.filter((m) => m.role === "user").at(-1)?.content ?? state.instruction;
  const want = state.template?.required_fields.length ? `\nFields wanted: ${state.template.required_fields.join(", ")}` : "";
  const out = await deps.models.smart.structured(IntakeOut, `${RULES}\n${INTAKE}`, `${chat}${want}\nLatest user message: ${latest}`, "intake");
  const intent = out.intent ?? "outreach";
  if (intent === "off_topic") {
    // blocked tells the route nothing is ready; a pending ask round (resume) is handed back so it is not consumed
    return { intent, blocked: true, needsIntake: false, askRounds: Math.max(0, state.askRounds - (state.needsIntake ? 1 : 0)), reply: OFF_TOPIC_REPLY, messages: [{ role: "assistant", content: OFF_TOPIC_REPLY }] };
  }
  return {
    senderFacts: { ...state.senderFacts, ...out.facts },
    persona: out.persona || state.persona,
    goal: out.goal || state.goal,
    intent,
    skipped: state.skipped || intent === "skip",
    blocked: false,
    needsIntake: false,
  };
};

import { logger } from "../../log";

const log = logger("agent.scope");
import { INTENT, OFF_TOPIC_REPLY, RULES } from "../prompts";
import { IntentOut } from "../schemas";
import type { AgentState, AgentUpdate, Deps } from "../state";

// Revise path has no intake: one cheap classification so off-topic text is refused at any point.
// Off-topic changes nothing and ends before the regeneration cap is touched. A classifier error fails open (outreach).
export const scope = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  let intent: "outreach" | "skip" | "off_topic" = "outreach";
  try {
    intent = (await deps.models.cheap.structured(IntentOut, `${RULES}\n${INTENT}`, `Latest user message: ${state.instruction}`, "scope")).intent ?? "outreach";
  } catch (err) {
    log.warn("scope_failed", { err });
  }
  if (intent !== "off_topic") return { intent };
  return { intent, blocked: true, reply: OFF_TOPIC_REPLY, messages: [{ role: "assistant", content: OFF_TOPIC_REPLY }] };
};

import { RESPOND, RULES } from "../prompts";
import type { AgentState, AgentUpdate, Deps } from "../state";

// The only node whose text streams to the user. Passes the runnable config so tokens are emitted.
export const respond = (deps: Deps) => async (state: AgentState, config?: unknown): Promise<AgentUpdate> => {
  const facts = [
    `mode: ${state.mode}`,
    `template: ${state.template?.slug ?? "none"}`,
    `generate_ready: ${state.generate}`,
    `previews_saved: ${state.results.length}, flagged: ${state.flagged}`,
    `last user message: ${state.messages.filter((m) => m.role === "user").at(-1)?.content ?? state.instruction}`,
  ].join("\n");
  const reply = await deps.models.smart.text(`${RULES}\n${RESPOND}`, facts, "respond", config);
  return { reply, messages: [{ role: "assistant", content: reply }] };
};

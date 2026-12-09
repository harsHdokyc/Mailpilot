import { END, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { AgentState, type AgentUpdate, type Deps } from "./state";
import { checkMissing } from "./nodes/check_missing";
import { chooseTemplate } from "./nodes/choose_template";
import { createTemplate } from "./nodes/create_template";
import { fillBase } from "./nodes/fill_base";
import { intake } from "./nodes/intake";
import { personalise } from "./nodes/personalise";
import { respond } from "./nodes/respond";
import { savePreview } from "./nodes/save_preview";
import { validate } from "./nodes/validate";

export const MAX_REGEN_PER_DAY = 3;

// Cost guard: max 3 regenerations per campaign per day, counted in campaign_usage (not user-writable).
const guard = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  if (!(await deps.db.bumpUsage(state.campaignId, "regen", MAX_REGEN_PER_DAY))) {
    const reply = `You have used all ${MAX_REGEN_PER_DAY} regenerations for this campaign today. Edit single emails by hand, or try again tomorrow.`;
    return { blocked: true, reply, messages: [{ role: "assistant", content: reply }] };
  }
  return { blocked: false };
};

export function buildGraph(deps: Deps, checkpointer: BaseCheckpointSaver) {
  const needsCreate = (s: AgentState) => !s.template || s.confidence < 0.6 || s.different;
  return new StateGraph(AgentState)
    .addNode("intake", intake(deps))
    .addNode("choose_template", chooseTemplate(deps))
    .addNode("create_template", createTemplate(deps))
    .addNode("check_missing", checkMissing(deps))
    .addNode("guard", guard(deps))
    .addNode("fill_base", fillBase(deps))
    .addNode("personalise", personalise(deps))
    .addNode("validate", validate(deps))
    .addNode("save_preview", savePreview(deps))
    .addNode("respond", respond(deps))
    .addConditionalEdges(START, (s) => (s.mode === "personalise" ? "personalise" : s.mode === "revise" ? "guard" : "intake"), ["personalise", "guard", "intake"])
    .addEdge("intake", "choose_template")
    .addConditionalEdges("choose_template", (s) => (needsCreate(s) ? "create_template" : "check_missing"), ["create_template", "check_missing"])
    .addEdge("create_template", "check_missing")
    .addConditionalEdges("check_missing", (s) => (s.needsIntake ? "intake" : "fill_base"), ["intake", "fill_base"])
    .addConditionalEdges("guard", (s) => (s.blocked ? END : "fill_base"), ["fill_base", END])
    // chat and revise both end at respond; the UI then loops the personalise route from offset 0 (chunks of 300)
    .addEdge("fill_base", "respond")
    .addEdge("personalise", "validate")
    .addConditionalEdges("validate", (s) => (s.retryIds.length ? "personalise" : "save_preview"), ["personalise", "save_preview"])
    .addConditionalEdges("save_preview", (s) => (s.mode === "revise" ? "respond" : END), ["respond", END])
    .addEdge("respond", END)
    .compile({ checkpointer });
}

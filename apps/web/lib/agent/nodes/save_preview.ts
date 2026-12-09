import type { AgentState, AgentUpdate, Deps } from "../state";

// Writes previews only; recipient status stays pending (nothing is sent from here).
export const savePreview = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  await deps.db.savePreview(state.results.map((i) => ({ id: i.id, subject: i.subject, body: i.body, variant: i.variant, issues: i.issues })));
  return {};
};

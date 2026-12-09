import { validateEmail } from "@mailpilot/shared";
import type { AgentState, AgentUpdate, Deps } from "../state";

// First failure: send those ids back to personalise once (retried=true). Second: keep and flag with issues.
export const validate = (_deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const rules = state.template?.rules;
  const results = state.results.map((i) => ({
    ...i,
    issues: validateEmail({ subject: i.subject, body: i.body, row: i, rules }).issues,
  }));
  const failed = results.filter((i) => i.issues.length);
  if (failed.length && !state.retried) return { results, retryIds: failed.map((i) => i.id), retried: true };
  return { results, retryIds: [], flagged: failed.length };
};

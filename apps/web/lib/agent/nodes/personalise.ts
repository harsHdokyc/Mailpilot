import { assignVariants, fillTemplate } from "@mailpilot/shared";
import { NEUTRAL_LINE, PERSONALISE, RULES } from "../prompts";
import { PersonaliseOut } from "../schemas";
import type { AgentState, AgentUpdate, Deps, Item, RecipientRow } from "../state";
import { fillSender, loadCtx, templateBase } from "./fill_base";

const BATCH = 20;
const PARALLEL = 5;

// Handles one chunk (state.offset .. +chunkSize), or only state.retryIds on the retry pass.
export const personalise = (deps: Deps) => async (state: AgentState): Promise<AgentUpdate> => {
  const all = await deps.db.listRecipients(state.campaignId); // pending and not edited, stable order
  const variants = assignVariants(all.map((r) => r.id), state.campaignId);
  const size = deps.chunkSize ?? 300;
  const retry = state.retried && state.retryIds.length > 0;
  const rows = retry ? all.filter((r) => state.retryIds.includes(r.id)) : all.slice(state.offset, state.offset + size);
  const { template, facts } = await loadCtx(deps, state);
  const base = state.base ?? (template ? templateBase(template, facts) : null);
  if (!base) throw new Error("no base text for campaign");
  const prior = new Map(state.results.map((i) => [i.id, i]));

  const batches: RecipientRow[][] = [];
  for (let i = 0; i < rows.length; i += BATCH) batches.push(rows.slice(i, i + BATCH));
  const items: Item[] = [];
  for (let i = 0; i < batches.length; i += PARALLEL) {
    const done = await Promise.all(batches.slice(i, i + PARALLEL).map(async (b) => {
      const payload = b.map((r) => ({
        recipientId: r.id, variant: variants[r.id]!, style: variants[r.id] === "A" ? template?.variant_a.style : template?.variant_b.style,
        subject: base[variants[r.id]!].subject, first_name: r.first_name, company: r.company, role: r.role, note: r.custom_note,
        fix: retry ? prior.get(r.id)?.issues : undefined,
      }));
      const out = await deps.models.cheap.structured(PersonaliseOut, `${RULES}\n${PERSONALISE}`, JSON.stringify(payload), "personalise");
      return b.map((r): Item => {
        const v = variants[r.id]!;
        const o = out.items.find((x) => x.recipientId === r.id);
        // The line sits right after the template's own greeting: drop a greeting the model added ("Hi Harsh, ..."), which would double it.
        const line = (o?.personalLine ?? "").replace(/\{\{[^}]*\}\}/g, "").trim().replace(/^(?:hi|hello|hey|dear)\b[^,.!?\n]{0,40}[,.!]\s*/i, "").trim() || NEUTRAL_LINE;
        const vals = { first_name: r.first_name ?? "there", company: r.company ?? "your team", role: r.role ?? "your role", personal_line: line };
        const subject = fillSender(fillTemplate((o?.subject ?? "").trim() || base[v].subject, vals), {}, "subject").slice(0, 60);
        return { id: r.id, email: r.email, variant: v, subject, body: fillSender(fillTemplate(base[v].body, vals), {}, "body"), line,
          first_name: r.first_name, company: r.company, issues: [] };
      });
    }));
    items.push(...done.flat());
  }
  if (retry) {
    const byId = new Map(items.map((i) => [i.id, i]));
    return { results: state.results.map((i) => byId.get(i.id) ?? i) };
  }
  const next = state.offset + rows.length;
  return { results: items, retried: false, retryIds: [], total: all.length, nextOffset: next, done: next >= all.length };
};

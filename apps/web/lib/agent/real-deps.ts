import type { SupabaseClient } from "@supabase/supabase-js";
import type { Template } from "@mailpilot/shared";
import { makeModels } from "./models";
import type { Db, Deps, StoredTemplate } from "./state";

// Uses the user-scoped client, so RLS applies to every query. userId is only for inserts.
export function createRealDeps(supabase: SupabaseClient, userId: string): Deps {
  const must = <T>(r: { data: T; error: { message: string; code?: string; details?: string; hint?: string } | null }) => {
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, details: r.error.details, hint: r.error.hint }); // keep the Postgres code/hint for the log
    return r.data;
  };
  const db: Db = {
    async listTemplates(uid) {
      const rows = must(await supabase.from("templates").select("*")) as (StoredTemplate & { user_id: string | null })[];
      // user's own first, then system
      return rows.sort((a, b) => Number(a.is_system) - Number(b.is_system)).filter((t) => t.is_system || t.user_id === (uid || userId));
    },
    async insertTemplate(uid, t: Template) {
      // unique (user_id, slug): on a clash retry once with a random suffix instead of failing every chat retry
      let res = await supabase.from("templates").insert({ ...t, user_id: uid, is_system: false }).select("id").single();
      if (res.error?.code === "23505") {
        res = await supabase.from("templates").insert({ ...t, slug: `${t.slug}_${Math.random().toString(36).slice(2, 6)}`, user_id: uid, is_system: false }).select("id").single();
      }
      return (must(res) as { id: string }).id;
    },
    async bumpUsage(campaignId, kind, limit) {
      return must(await supabase.rpc("bump_usage", { p_campaign: campaignId, p_kind: kind, p_limit: limit })) === true;
    },
    async getCampaign(id) {
      const row = must(await supabase.from("campaigns").select("template_id, sender_facts").eq("id", id).single()) as {
        template_id: string | null; sender_facts: Record<string, unknown> | null;
      };
      return { template_id: row.template_id, sender_facts: row.sender_facts ?? {} };
    },
    async updateCampaign(id, patch) {
      must(await supabase.from("campaigns").update(patch).eq("id", id));
    },
    async listRecipients(campaignId) {
      return must(
        await supabase.from("recipients").select("id, email, first_name, company, role, custom_note")
          .eq("campaign_id", campaignId).eq("status", "pending").eq("edited", false).order("id"),
      ) as never;
    },
    async savePreview(rows) {
      // shortcut: one update per row in slices of 25; switch to an RPC if chunks grow
      for (let i = 0; i < rows.length; i += 25) {
        await Promise.all(rows.slice(i, i + 25).map(async ({ id, ...r }) => must(await supabase.from("recipients").update(r).eq("id", id))));
      }
    },
  };
  return { models: makeModels(), db };
}

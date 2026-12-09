// Called by Cron every 15 min (see 0002_cron.sql). Logic lives in _shared/check-replies-core.ts (unit-tested).
import { createClient } from "npm:@supabase/supabase-js@2";
import { refreshAccessToken } from "../_shared/gmail.ts";
import { getThreadMessages, searchBounces } from "../_shared/gmail-read.ts";
import { runCheckReplies, type Deps } from "../_shared/check-replies-core.ts";

const READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

Deno.serve(async (req) => {
  // only Cron (which sends the service role key) may trigger a run; the public anon key must not
  if (req.headers.get("Authorization") !== `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`) {
    return new Response("forbidden", { status: 403 });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const tokens = new Map<string, Promise<string>>(); // one access token per user per run
  const accessToken = (userId: string) => {
    if (!tokens.has(userId)) {
      tokens.set(userId, (async () => {
        const { data } = await db.rpc("get_gmail_token", { p_user: userId });
        if (typeof data !== "string") throw new Error("invalid_grant");
        return refreshAccessToken(data, Deno.env.get("GOOGLE_CLIENT_ID")!, Deno.env.get("GOOGLE_CLIENT_SECRET")!);
      })());
    }
    return tokens.get(userId)!;
  };

  const deps: Deps = {
    async usersWithReadAccess() {
      const { data } = await db.from("gmail_connections").select("user_id, gmail_address")
        .eq("status", "ok").contains("scopes", [READ_SCOPE]);
      return (data ?? []).map((c) => ({ userId: c.user_id, address: c.gmail_address }));
    },
    async listSent(userId) {
      const { data } = await db.from("recipients").select("id, email, campaign_id, gmail_thread_id")
        .eq("user_id", userId).eq("status", "sent").not("gmail_thread_id", "is", null).limit(200);
      return (data ?? []).map((r) => ({ id: r.id, email: r.email, campaignId: r.campaign_id, threadId: r.gmail_thread_id }));
    },
    async getThread(userId, threadId) { return getThreadMessages(await accessToken(userId), threadId); },
    async searchBounces(userId) { return searchBounces(await accessToken(userId)); },
    async markReplied(r, m) {
      await db.from("recipients").update({ status: "replied" }).eq("id", r.id);
      const { data: rec } = await db.from("recipients").select("user_id").eq("id", r.id).single();
      await db.from("messages").insert({
        user_id: rec?.user_id, recipient_id: r.id, direction: "in",
        gmail_message_id: m.id, gmail_thread_id: r.threadId, snippet: m.snippet,
      });
    },
    async markBounced(r) { await db.from("recipients").update({ status: "bounced" }).eq("id", r.id); },
    async addBlock(userId, email, reason) {
      await db.from("block_list").upsert({ user_id: userId, email: email.toLowerCase(), reason }, { onConflict: "user_id,email" });
    },
    async campaignCounts(campaignId) {
      const { data } = await db.from("campaign_stats").select("sent, replied, bounced").eq("campaign_id", campaignId);
      const t = (data ?? []).reduce((a, r) => ({ s: a.s + r.sent, r: a.r + r.replied, b: a.b + r.bounced }), { s: 0, r: 0, b: 0 });
      // the view's "sent" already includes replied + bounced; core expects them separate
      return { sent: t.s - t.r - t.b, replied: t.r, bounced: t.b };
    },
    async pauseCampaign(campaignId) {
      const { data } = await db.from("campaigns").update({ status: "paused" }).eq("id", campaignId).eq("status", "sending").select("id");
      return (data ?? []).length > 0;
    },
    async markBroken(userId) {
      await db.from("gmail_connections").update({ status: "broken" }).eq("user_id", userId);
      await db.from("campaigns").update({ status: "paused" }).eq("user_id", userId).eq("status", "sending");
    },
  };

  const summary = await runCheckReplies(deps);
  return new Response(JSON.stringify(summary), { headers: { "Content-Type": "application/json" } });
});

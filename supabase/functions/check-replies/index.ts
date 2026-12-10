// Called by Cron every 15 min (see 0002_cron.sql). Logic lives in _shared/check-replies-core.ts (unit-tested).
import { createClient } from "npm:@supabase/supabase-js@2";
import { refreshAccessToken } from "../_shared/gmail.ts";
import { getThreadMessages, recentInboundThreadIds, searchBounces } from "../_shared/gmail-read.ts";
import { runCheckReplies, type Deps } from "../_shared/check-replies-core.ts";
import { classify, createLog, type Log } from "../_shared/log.ts";
import { isServiceCaller } from "../_shared/auth.ts";

const READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`missing_env_${k}`);
  return v;
};

Deno.serve(async (req) => {
  const log = createLog("check-replies");
  // only Cron (which sends the service role key) may trigger a run; the public anon key must not
  if (!isServiceCaller(req.headers.get("Authorization"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"))) {
    // Diagnostic only: length + first 3 chars (format marker like "eyJ" JWT or "sb_" new key), never the key.
    const shape = (s: string) => ({ len: s.length, prefix: s.slice(0, 3) });
    log("warn", "forbidden", {
      got: shape((req.headers.get("Authorization") ?? "").replace(/^Bearer /, "")),
      expected: shape(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""),
    });
    return new Response("forbidden", { status: 403 });
  }
  try {
    const summary = await run(log);
    log("info", "run.done", { summary });
    return new Response(JSON.stringify(summary), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    log("error", "run.failed", { err: e });
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "error", reason: classify(e) }, { status: 500 });
  }
});

async function run(log: Log) {
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
  // Surface DB errors (they used to be ignored and looked like "no data"), keeping the Postgres code/hint.
  const ok = <T>(r: { data: T; error: { message: string; code?: string; details?: string; hint?: string } | null }) => {
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, details: r.error.details, hint: r.error.hint });
    return r.data;
  };
  const tokens = new Map<string, Promise<string>>(); // one access token per user per run
  const accessToken = (userId: string) => {
    if (!tokens.has(userId)) {
      tokens.set(userId, (async () => {
        const data = ok(await db.rpc("get_gmail_token", { p_user: userId }));
        if (typeof data !== "string") throw new Error("invalid_grant");
        return refreshAccessToken(data, env("GOOGLE_CLIENT_ID"), env("GOOGLE_CLIENT_SECRET"));
      })());
    }
    return tokens.get(userId)!;
  };

  const deps: Deps = {
    log,
    // Runs every minute: the cheap path only reads threads with new mail; every 15th minute does the full scan as a safety net.
    recentInbound: async (userId) => recentInboundThreadIds(await accessToken(userId)),
    fullScan: new Date().getUTCMinutes() % 15 === 0,
    async usersWithReadAccess() {
      const data = ok(await db.from("gmail_connections").select("user_id, gmail_address")
        .eq("status", "ok").contains("scopes", [READ_SCOPE]));
      return (data ?? []).map((c) => ({ userId: c.user_id, address: c.gmail_address }));
    },
    async listSent(userId) {
      const data = ok(await db.from("recipients").select("id, email, campaign_id, gmail_thread_id")
        .eq("user_id", userId).eq("status", "sent").not("gmail_thread_id", "is", null)
        .gte("send_after", new Date(Date.now() - 45 * 864e5).toISOString()) // replies after 45 days are not worth polling
        .order("send_after", { ascending: false }).limit(500)); // newest first so old unanswered mail never starves new mail
      return (data ?? []).map((r) => ({ id: r.id, email: r.email, campaignId: r.campaign_id, threadId: r.gmail_thread_id }));
    },
    async getThread(userId, threadId) { return getThreadMessages(await accessToken(userId), threadId); },
    async searchBounces(userId) { return searchBounces(await accessToken(userId)); },
    async markReplied(r, m) {
      ok(await db.from("recipients").update({ status: "replied" }).eq("id", r.id));
      const rec = ok(await db.from("recipients").select("user_id").eq("id", r.id).single());
      ok(await db.from("messages").insert({
        user_id: rec?.user_id, recipient_id: r.id, direction: "in",
        gmail_message_id: m.id, gmail_thread_id: r.threadId, snippet: m.snippet,
      }));
    },
    async markBounced(r) { ok(await db.from("recipients").update({ status: "bounced" }).eq("id", r.id)); },
    async addBlock(userId, email, reason) {
      ok(await db.from("block_list").upsert({ user_id: userId, email: email.toLowerCase(), reason }, { onConflict: "user_id,email" }));
    },
    async campaignCounts(campaignId) {
      const data = ok(await db.from("campaign_stats").select("sent, replied, bounced").eq("campaign_id", campaignId));
      const t = (data ?? []).reduce((a, r) => ({ s: a.s + r.sent, r: a.r + r.replied, b: a.b + r.bounced }), { s: 0, r: 0, b: 0 });
      // the view's "sent" already includes replied + bounced; core expects them separate
      return { sent: t.s - t.r - t.b, replied: t.r, bounced: t.b };
    },
    async pauseCampaign(campaignId) {
      const data = ok(await db.from("campaigns").update({ status: "paused" }).eq("id", campaignId).eq("status", "sending").select("id"));
      return (data ?? []).length > 0;
    },
    async markBroken(userId) {
      ok(await db.from("gmail_connections").update({ status: "broken" }).eq("user_id", userId));
      ok(await db.from("campaigns").update({ status: "paused" }).eq("user_id", userId).eq("status", "sending"));
    },
  };

  return runCheckReplies(deps);
}

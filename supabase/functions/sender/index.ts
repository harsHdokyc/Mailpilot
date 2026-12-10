// Thin Deno glue: builds real deps for runSender. Logic and tests live in ../_shared/sender-core.ts.
// Not runnable in this repo's tooling (needs Deno + a Supabase project); never log tokens or bodies.
import { createClient } from "npm:@supabase/supabase-js@2";
import { refreshAccessToken, sendMessage } from "../_shared/gmail.ts";
import { runSender, type SenderDeps } from "../_shared/sender-core.ts";
import { classify, createLog, type Log } from "../_shared/log.ts";
import { isServiceCaller } from "../_shared/auth.ts";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`missing_env_${k}`);
  return v;
};

function buildDeps(log: Log): SenderDeps {
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  // keep the Postgres code/hint/details so the log says why (e.g. 42883 = function missing, migration not applied)
  const fail = (e: { message: string; code?: string; details?: string; hint?: string }, what?: string) =>
    Object.assign(new Error(what ? `${what}: ${e.message}` : e.message), { code: e.code, details: e.details, hint: e.hint });
  const ok = <T>(r: { data: T; error: { message: string; code?: string; details?: string; hint?: string } | null }) => {
    if (r.error) throw fail(r.error);
    return r.data;
  };
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const r = await db.rpc(fn, args);
    if (r.error) throw fail(r.error, `rpc ${fn}`);
    return r.data;
  };
  return {
    log,
    now: () => new Date(),
    rng: Math.random,
    readBatch: async (qty) =>
      ((await rpc("read_send_batch", { p_qty: qty })) as { msg_id: number; message: { recipient_id: string } }[]).map((m) => ({
        msgId: m.msg_id,
        recipientId: m.message.recipient_id,
      })),
    ack: async (id) => void (await rpc("ack_send", { p_msg_id: id })),
    archive: async (id) => void (await rpc("archive_send", { p_msg_id: id })),
    enqueue: async (id, delay) => void (await rpc("enqueue_send", { p_recipient: id, p_delay: delay })),
    getRecipient: async (id) =>
      ok(await db.from("recipients").select("id,user_id,campaign_id,email,subject,body,status,attempts").eq("id", id).maybeSingle()),
    getCampaign: async (id) =>
      ok(await db.from("campaigns").select("id,status,daily_limit,window_start,window_end").eq("id", id).maybeSingle()),
    getUser: async (userId) => {
      const p = ok(await db.from("profiles").select("timezone").eq("id", userId).maybeSingle());
      const c = ok(await db.from("gmail_connections").select("gmail_address").eq("user_id", userId).maybeSingle());
      return { timezone: p?.timezone ?? "Asia/Kolkata", address: c?.gmail_address ?? "" };
    },
    isBlocked: async (userId, email) =>
      !!ok(await db.from("block_list").select("email").eq("user_id", userId).eq("email", email.toLowerCase()).maybeSingle()),
    countSentSince: async (userId, since) => {
      const r = await db.from("send_log").select("*", { count: "exact", head: true }).eq("user_id", userId).gte("sent_at", since.toISOString());
      if (r.error) throw new Error(r.error.message);
      return r.count ?? 0;
    },
    updateRecipient: async (id, patch) => void ok(await db.from("recipients").update(patch).eq("id", id)),
    recordSent: async (r) => {
      ok(await db.from("messages").insert({ user_id: r.userId, recipient_id: r.recipientId, direction: "out", gmail_message_id: r.gmailMessageId, gmail_thread_id: r.threadId }));
      ok(await db.from("send_log").insert({ user_id: r.userId, recipient_id: r.recipientId }));
    },
    countOpen: async (campaignId) => {
      const r = await db.from("recipients").select("*", { count: "exact", head: true }).eq("campaign_id", campaignId).in("status", ["queued", "approved"]);
      if (r.error) throw new Error(r.error.message);
      return r.count ?? 0;
    },
    setCampaignStatus: async (id, status) => void ok(await db.from("campaigns").update({ status }).eq("id", id)),
    pauseUserCampaigns: async (userId) => void ok(await db.from("campaigns").update({ status: "paused" }).eq("user_id", userId).eq("status", "sending")),
    markConnectionBroken: async (userId) => void ok(await db.from("gmail_connections").update({ status: "broken" }).eq("user_id", userId)),
    claim: async (id) => {
      const r = await db.from("recipients").update({ status: "sending", claimed_at: new Date().toISOString() }).eq("id", id).in("status", ["queued", "approved"]).select("id");
      if (r.error) throw new Error(r.error.message);
      return (r.data ?? []).length === 1;
    },
    countInFlight: async (userId) => {
      const r = await db.from("recipients").select("*", { count: "exact", head: true }).eq("user_id", userId).eq("status", "sending");
      if (r.error) throw new Error(r.error.message);
      return r.count ?? 0;
    },
    recoverStuck: async () => Number(await rpc("recover_stuck_sends", {})) || 0,
    getAccessToken: async (userId) => {
      const refresh = await rpc("get_gmail_token", { p_user: userId });
      if (typeof refresh !== "string") throw new Error("invalid_grant"); // no stored token: treat as broken connection
      return refreshAccessToken(refresh, env("GOOGLE_CLIENT_ID"), env("GOOGLE_CLIENT_SECRET"));
    },
    send: (token, m) => sendMessage(token, m),
  };
}

Deno.serve(async (req) => {
  const log = createLog("sender");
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
    const summary = await runSender(buildDeps(log));
    log("info", "run.done", { summary });
    return Response.json({ ok: true, ...summary });
  } catch (e) {
    log("error", "run.failed", { err: e });
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "error", reason: classify(e) }, { status: 500 });
  }
});

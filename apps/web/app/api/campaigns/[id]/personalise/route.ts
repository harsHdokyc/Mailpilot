import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { LIMITS } from "@/lib/config";
import { buildGraph } from "@/lib/agent/graph";
import { getCheckpointer } from "@/lib/agent/checkpointer";
import { createRealDeps } from "@/lib/agent/real-deps";
import { addContext, errorResponse, logger, withLog } from "@/lib/log";

export const runtime = "nodejs";
export const maxDuration = 300;

const log = logger("personalise");

// POST /api/campaigns/:id/personalise?offset=N -> personalises + validates one chunk (up to 300 recipients).
// The UI calls it again with nextOffset until done is true.
export const POST = withLog("personalise", async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const offset = Number(new URL(request.url).searchParams.get("offset") ?? 0);
  if (!z.string().uuid().safeParse(id).success || !Number.isInteger(offset) || offset < 0) {
    log.warn("bad_request", { id, offset });
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  addContext({ userId: user.id, campaignId: id, offset });
  const { data: campaign, error: campaignErr } = await supabase.from("campaigns").select("id").eq("id", id).maybeSingle(); // RLS: own rows only
  if (campaignErr) return errorResponse("personalise", "campaign.load_failed", campaignErr, { code: "db_error" });
  if (!campaign) return Response.json({ error: "not_found" }, { status: 404 });
  // cost guard: one count per chunk call, so repeating the route cannot burn unlimited model calls
  const { data: allowed, error: usageErr } = await supabase.rpc("bump_usage", { p_campaign: id, p_kind: "personalise", p_limit: LIMITS.personaliseChunksPerDay });
  if (usageErr) return errorResponse("personalise", "usage.rpc_failed", usageErr, { code: "usage_check_failed" }); // e.g. migration 0008 missing: not "daily limit"
  if (allowed !== true) return Response.json({ error: "daily_limit" }, { status: 429 });

  const t0 = Date.now();
  try {
    const graph = buildGraph(createRealDeps(supabase, user.id), await getCheckpointer());
    const out = await graph.invoke(
      { mode: "personalise", campaignId: id, userId: user.id, offset },
      { configurable: { thread_id: id } },
    );
    log.info("chunk.done", { total: out.total, flagged: out.flagged, done: out.done, ms: Date.now() - t0 });
    return Response.json({ done: out.done, nextOffset: out.nextOffset, total: out.total, flagged: out.flagged });
  } catch (e) {
    return errorResponse("personalise", "generation.failed", e, { code: "generation_failed", fields: { ms: Date.now() - t0 } });
  }
});

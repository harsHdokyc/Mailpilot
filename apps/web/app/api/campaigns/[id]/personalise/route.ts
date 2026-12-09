import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { LIMITS } from "@/lib/config";
import { buildGraph } from "@/lib/agent/graph";
import { getCheckpointer } from "@/lib/agent/checkpointer";
import { createRealDeps } from "@/lib/agent/real-deps";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST /api/campaigns/:id/personalise?offset=N -> personalises + validates one chunk (up to 300 recipients).
// The UI calls it again with nextOffset until done is true.
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const offset = Number(new URL(request.url).searchParams.get("offset") ?? 0);
  if (!z.string().uuid().safeParse(id).success || !Number.isInteger(offset) || offset < 0) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { data: campaign } = await supabase.from("campaigns").select("id").eq("id", id).maybeSingle(); // RLS: own rows only
  if (!campaign) return Response.json({ error: "not_found" }, { status: 404 });
  // cost guard: one count per chunk call, so repeating the route cannot burn unlimited model calls
  const { data: allowed } = await supabase.rpc("bump_usage", { p_campaign: id, p_kind: "personalise", p_limit: LIMITS.personaliseChunksPerDay });
  if (allowed !== true) return Response.json({ error: "daily_limit" }, { status: 429 });

  try {
    const graph = buildGraph(createRealDeps(supabase, user.id), await getCheckpointer());
    const out = await graph.invoke(
      { mode: "personalise", campaignId: id, userId: user.id, offset },
      { configurable: { thread_id: id } },
    );
    return Response.json({ done: out.done, nextOffset: out.nextOffset, total: out.total, flagged: out.flagged });
  } catch {
    return Response.json({ error: "generation_failed" }, { status: 500 });
  }
}

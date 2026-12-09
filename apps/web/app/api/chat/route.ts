import { Command } from "@langchain/langgraph";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { LIMITS } from "@/lib/config";
import { buildGraph } from "@/lib/agent/graph";
import { getCheckpointer } from "@/lib/agent/checkpointer";
import { createRealDeps } from "@/lib/agent/real-deps";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z.object({ campaignId: z.string().uuid(), message: z.string().trim().min(1).max(4000) });

// POST {campaignId, message} -> Server-Sent Events: token | question | status | done | error
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const { campaignId, message } = parsed.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { data: campaign } = await supabase.from("campaigns").select("id, template_id").eq("id", campaignId).maybeSingle(); // RLS: own rows only
  if (!campaign) return Response.json({ error: "not_found" }, { status: 404 });
  // cost guard: every chat message runs the smart model, so cap messages per campaign per day
  const { data: allowed } = await supabase.rpc("bump_usage", { p_campaign: campaignId, p_kind: "chat", p_limit: LIMITS.chatPerDay });
  if (allowed !== true) return Response.json({ error: "daily_limit" }, { status: 429 });

  await supabase.from("chat_messages").insert({ campaign_id: campaignId, user_id: user.id, role: "user", content: message });

  const graph = buildGraph(createRealDeps(supabase, user.id), await getCheckpointer());
  const config = { configurable: { thread_id: campaignId } };
  const pending = pendingQuestion(await graph.getState(config));

  let input: Command | Record<string, unknown>;
  if (pending) {
    input = new Command({ resume: message }); // answer to the assistant's follow-up question
  } else {
    // after a preview exists, chat means "change the emails"; before that it means "build them"
    const { count } = await supabase.from("recipients").select("id", { count: "exact", head: true })
      .eq("campaign_id", campaignId).not("subject", "is", null);
    const revise = !!campaign.template_id && (count ?? 0) > 0;
    input = { mode: revise ? "revise" : "chat", campaignId, userId: user.id, instruction: message, messages: [{ role: "user", content: message }] };
  }

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      let streamed = "";
      try {
        const stream = await graph.stream(input as never, { ...config, streamMode: ["messages", "updates"] });
        for await (const [mode, data] of stream as AsyncIterable<[string, unknown]>) {
          if (mode === "updates") {
            const node = Object.keys(data as object)[0];
            if (node && node !== "__interrupt__") send("status", { node });
          } else if (mode === "messages") {
            const [chunk, meta] = data as [{ text?: string }, { langgraph_node?: string }];
            if (meta?.langgraph_node === "respond" && chunk.text) {
              streamed += chunk.text;
              send("token", { text: chunk.text });
            }
          }
        }
        const snap = await graph.getState(config);
        const question = pendingQuestion(snap);
        const values = snap.values as { reply?: string; base?: unknown; nextOffset?: number; done?: boolean; blocked?: boolean };
        const assistant = question ?? (streamed || values.reply || "");
        if (question) send("question", { text: question });
        if (assistant) {
          await supabase.from("chat_messages").insert({ campaign_id: campaignId, user_id: user.id, role: "assistant", content: assistant });
        }
        send("done", { ready: !question && !!values.base && !values.blocked, nextOffset: values.nextOffset ?? 0, done: values.done ?? false });
      } catch {
        send("error", { message: "Something went wrong. Please try again." }); // no internals, tokens or email text
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" } });
}

// The text of the interrupt the graph is waiting on, if any.
function pendingQuestion(snapshot: { tasks?: { interrupts?: { value?: unknown }[] }[] }): string | null {
  const v = snapshot.tasks?.flatMap((t) => t.interrupts ?? [])[0]?.value;
  return v == null ? null : String(v);
}

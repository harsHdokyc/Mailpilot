"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiMessage } from "@/lib/report-client-error";
import { chatOptions, qk, type ChatMsg } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";

export function ChatTab({ campaignId }: { campaignId: string }) {
  const qc = useQueryClient();
  const { data: messages, error: loadError } = useQuery(chatOptions(campaignId));
  const [input, setInput] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, progress]);

  // The query cache is the live message list while streaming.
  const setMsgs = (fn: (m: ChatMsg[]) => ChatMsg[]) => qc.setQueryData<ChatMsg[]>(qk.chat(campaignId), (m) => fn(m ?? []));
  const patchLast = (fn: (t: string) => string) => setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, content: fn(x.content) } : x)));

  // Personalise in chunks of 300 until the server says done, then point the user to the Send tab.
  async function generate() {
    let offset = 0;
    for (;;) {
      setProgress(offset === 0 ? "Writing your emails…" : `Writing emails… ${offset} done`);
      const res = await fetch(`/api/campaigns/${campaignId}/personalise?offset=${offset}`, { method: "POST" });
      if (!res.ok) throw new Error(apiMessage(await res.json().catch(() => ({})), `Email generation failed (HTTP ${res.status}).`));
      const j: { done: boolean; nextOffset: number; total: number; flagged: number } = await res.json();
      if (j.done || j.nextOffset <= offset) {
        setProgress(`Done: ${j.total} emails ready${j.flagged ? `, ${j.flagged} need a look` : ""}. Open the Send tab to choose when they go out.`);
        return;
      }
      offset = j.nextOffset;
    }
  }

  const chat = useMutation({
    mutationFn: async (text: string) => {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campaignId, message: text }) });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(res.status === 404 ? "Campaign not found." : apiMessage(j, `Could not reach the assistant (HTTP ${res.status}).`));
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let ready = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const blocks = buf.split("\n\n");
        buf = blocks.pop() ?? "";
        for (const b of blocks) {
          const event = /^event: (.+)$/m.exec(b)?.[1];
          const data = JSON.parse(/^data: (.+)$/m.exec(b)?.[1] ?? "{}");
          if (event === "token") patchLast((t) => t + data.text);
          else if (event === "question") patchLast((t) => t || data.text);
          else if (event === "status") setProgress(`Working: ${String(data.node).replace(/_/g, " ")}…`);
          else if (event === "error") throw new Error(apiMessage(data, "The assistant failed."));
          else if (event === "done") ready = !!data.ready;
        }
      }
      setProgress(null);
      if (ready) await generate();
      return ready;
    },
    onMutate: (text) => {
      setInput("");
      setProgress(null);
      setMsgs((m) => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
    },
    onError: () => setProgress(null),
    // Emails were written: the recipient rows, tracking list and ready count all changed.
    onSuccess: (ready) => {
      if (ready) for (const queryKey of [qk.recipients(campaignId), qk.tracking(campaignId), qk.sendReady(campaignId)]) void qc.invalidateQueries({ queryKey });
    },
  });

  const busy = chat.isPending;
  const submit = () => { const t = input.trim(); if (t && !busy) chat.mutate(t); };

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Chat</h2>
      {messages?.length === 0 && (
        <p className="text-sm text-muted-foreground">Tell me who you are and what you want, e.g. “I'm a React developer, send my intro to these founders.” I may ask up to two follow-up questions.</p>
      )}
      <div className="max-h-[420px] min-h-40 space-y-2 overflow-y-auto rounded-md border p-3">
        {loadError ? <p className="text-sm text-destructive">Could not load messages: {loadError.message}</p>
          : !messages ? <ChatListSkeleton />
          : messages.map((m, i) => (
            <p key={i} className={`whitespace-pre-wrap rounded-md p-2 text-sm ${m.role === "user" ? "bg-muted" : "border"}`}>
              <b>{m.role === "user" ? "You" : "MailPilot"}:</b> {m.content || "…"}
            </p>
          ))}
        {progress && <p role="status" className="text-sm text-muted-foreground">{progress}</p>}
        <div ref={end} />
      </div>
      {/* The e2e script finds this by its crimson inline colour (Next's route announcer also has role=alert), so keep the inline style. */}
      {chat.error && <p role="alert" className="text-sm" style={{ color: "crimson" }}>{chat.error.message}</p>}
      <div className="flex gap-2">
        <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} disabled={busy}
          placeholder="Describe yourself and your goal, or ask for a change (e.g. make it more formal)"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        <Button onClick={submit} disabled={busy || !input.trim()}>{busy ? "Working…" : "Send"}</Button>
      </div>
    </section>
  );
}

function ChatListSkeleton() {
  return <div className="space-y-2"><Skeleton className="h-10 w-3/4" /><Skeleton className="h-10 w-2/3" /></div>;
}

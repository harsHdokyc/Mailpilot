"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiMessage } from "@/lib/report-client-error";
import { chatOptions, qk, sendReadyOptions, type ChatMsg } from "@/lib/queries";
import Link from "next/link";
import { Dialogue } from "@/components/chat/dialogue";
import { Composer } from "@/components/chat/composer";
import { Brief } from "@/components/chat/brief";
import { chatKeys } from "@/lib/chat-queries";

export function ChatTab({ campaignId }: { campaignId: string }) {
  const qc = useQueryClient();
  const { data: messages, error: loadError } = useQuery(chatOptions(campaignId));
  const { data: ready } = useQuery(sendReadyOptions(campaignId));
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
      for (const queryKey of [chatKeys.context(campaignId), chatKeys.usage(campaignId)]) void qc.invalidateQueries({ queryKey });
      if (ready) for (const queryKey of [qk.recipients(campaignId), qk.tracking(campaignId), qk.sendReady(campaignId)]) void qc.invalidateQueries({ queryKey });
    },
  });

  const busy = chat.isPending;
  const hasEmails = (ready ?? 0) > 0;
  const submit = () => { const t = input.trim(); if (t && !busy) chat.mutate(t); };

  const lastIsAssistant = messages?.at(-1)?.role === "assistant";
  return (
    <section className="grid gap-14 lg:grid-cols-[1fr_340px] lg:gap-16">
      <div className="min-w-0">
        <h2 className="sr-only">Chat</h2>
        {messages?.length === 0 && (
          <p className="mb-8 max-w-[560px] border-l-2 border-signal pl-[18px] text-base leading-[1.6] text-ink2">Tell me who you are and what you want, e.g. “I'm a React developer, send my intro to these founders.” I may ask up to two follow-up questions.</p>
        )}
        {loadError ? <p className="text-sm text-destructive">Could not load messages: {loadError.message}</p>
          : !messages ? <ChatListSkeleton />
          : <Dialogue messages={messages} streaming={busy && lastIsAssistant} />}
        {progress && <p role="status" className="eyebrow mb-6 !normal-case sm:ml-[102px]">{progress}</p>}
        <div ref={end} />
        {/* The e2e script finds this by its crimson inline colour (Next's route announcer also has role=alert), so keep the inline style. */}
        {chat.error && <p role="alert" className="mb-3 text-sm" style={{ color: "crimson" }}>{chat.error.message}</p>}
        <Composer value={input} onChange={setInput} onSubmit={submit} busy={busy} />
        {hasEmails && (
          <div className="mt-[22px] flex justify-end">
            <Link href={`/campaigns/${campaignId}?tab=send`} className="inline-flex items-center gap-2.5 rounded-full bg-foreground px-[18px] py-2.5 text-sm font-medium text-background">Continue to Send <span className="text-signal">→</span></Link>
          </div>
        )}
      </div>
      <Brief campaignId={campaignId} />
    </section>
  );
}

function ChatListSkeleton() {
  return <div className="space-y-4" aria-hidden><div className="h-8 w-3/4 animate-pulse rounded-sm bg-nude" /><div className="h-4 w-2/3 animate-pulse rounded-sm bg-nude" /></div>;
}

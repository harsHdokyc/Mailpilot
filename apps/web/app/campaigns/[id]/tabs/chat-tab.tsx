"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { apiMessage } from "@/lib/report-client-error";

type Msg = { role: "user" | "assistant"; content: string };

export function ChatTab({ campaignId }: { campaignId: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    createClient().from("chat_messages").select("role, content").eq("campaign_id", campaignId).order("created_at")
      .then(({ data }) => setMessages((data ?? []) as Msg[]));
  }, [campaignId]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, progress]);

  const patchLast = (fn: (t: string) => string) =>
    setMessages((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, content: fn(x.content) } : x)));

  // Personalise in chunks of 300 until the server says done, then point the user to the preview.
  async function generate() {
    let offset = 0;
    for (;;) {
      setProgress(offset === 0 ? "Writing your emails…" : `Writing emails… ${offset} done`);
      const res = await fetch(`/api/campaigns/${campaignId}/personalise?offset=${offset}`, { method: "POST" });
      if (!res.ok) throw new Error(apiMessage(await res.json().catch(() => ({})), `Email generation failed (HTTP ${res.status}).`));
      const j: { done: boolean; nextOffset: number; total: number; flagged: number } = await res.json();
      if (j.done || j.nextOffset <= offset) {
        setProgress(`Done: ${j.total} emails ready${j.flagged ? `, ${j.flagged} need a look` : ""}. Open the Preview tab to check and edit them.`);
        return;
      }
      offset = j.nextOffset;
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setError(null);
    setProgress(null);
    setBusy(true);
    setMessages((m) => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
    try {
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Chat</h2>
      {messages.length === 0 && (
        <p style={{ color: "#555" }}>Tell me who you are and what you want, e.g. “I'm a React developer, send my intro to these founders.” I may ask up to two follow-up questions.</p>
      )}
      <div style={{ border: "1px solid #ddd", padding: 12, minHeight: 160, maxHeight: 420, overflowY: "auto" }}>
        {messages.map((m, i) => (
          <p key={i} style={{ background: m.role === "user" ? "#eef" : "#f6f6f6", padding: 8, whiteSpace: "pre-wrap" }}>
            <b>{m.role === "user" ? "You" : "MailPilot"}:</b> {m.content || "…"}
          </p>
        ))}
        {progress && <p role="status" style={{ color: "#555" }}>{progress}</p>}
        <div ref={end} />
      </div>
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      <p style={{ display: "flex", gap: 8 }}>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} style={{ flex: 1 }} disabled={busy}
          placeholder="Describe yourself and your goal, or ask for a change (e.g. make it more formal)"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <button onClick={send} disabled={busy || !input.trim()}>{busy ? "Working…" : "Send"}</button>
      </p>
    </section>
  );
}

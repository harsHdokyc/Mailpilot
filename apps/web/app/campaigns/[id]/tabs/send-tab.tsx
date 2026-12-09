"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { apiMessage } from "@/lib/report-client-error";

const STATUSES = ["pending", "approved", "queued", "sending", "sent", "replied", "bounced", "failed", "skipped"] as const;
type Result = { queued: number; skipped: number; firstSendAt: string; lastSendAt: string };

export function SendTab({ campaignId }: { campaignId: string }) {
  const [supabase] = useState(() => createClient());
  const [limit, setLimit] = useState(30);
  const [start, setStart] = useState("10:00");
  const [end, setEnd] = useState("18:00");
  const [tz, setTz] = useState("");
  const [status, setStatus] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  const loadCounts = useCallback(async () => {
    const rs = await Promise.all(STATUSES.map((s) =>
      supabase.from("recipients").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", s)));
    setCounts(Object.fromEntries(STATUSES.map((s, i) => [s, rs[i].count ?? 0])));
    const { data } = await supabase.from("campaigns").select("status").eq("id", campaignId).maybeSingle();
    if (data) setStatus(data.status);
  }, [supabase, campaignId]);

  useEffect(() => {
    (async () => {
      const { data: c } = await supabase.from("campaigns").select("daily_limit,window_start,window_end").eq("id", campaignId).maybeSingle();
      if (c) { setLimit(c.daily_limit ?? 30); setStart(String(c.window_start ?? "10:00").slice(0, 5)); setEnd(String(c.window_end ?? "18:00").slice(0, 5)); }
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: p } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
        setTz(p?.timezone ?? "Asia/Kolkata");
      }
    })();
    loadCounts();
    const t = setInterval(loadCounts, 10_000);
    return () => clearInterval(t);
  }, [supabase, campaignId, loadCounts]);

  async function post(resume: boolean) {
    const res = await fetch(`/api/campaigns/${campaignId}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resume }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(apiMessage(j, `error ${res.status}`));
    setResult(j as Result);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true); setMsg(""); setResult(null);
    try { await fn(); } catch (e) { setMsg(e instanceof Error ? e.message : "failed"); }
    setBusy(false);
    loadCounts();
  }

  const approve = () => run(async () => {
    const l = Math.min(100, Math.max(1, Math.floor(limit) || 30));
    if (!(start < end)) throw new Error("Window end must be after window start");
    const { error } = await supabase.from("campaigns").update({ daily_limit: l, window_start: start, window_end: end }).eq("id", campaignId);
    if (error) throw new Error(error.message);
    setLimit(l);
    await post(false);
  });
  const pause = () => run(async () => {
    const { error } = await supabase.from("campaigns").update({ status: "paused" }).eq("id", campaignId);
    if (error) throw new Error(error.message);
    setMsg("Paused. The sender stops within a minute.");
  });
  const resume = () => run(() => post(true));

  const box = { border: "1px solid #ddd", borderRadius: 8, padding: 12, marginBottom: 12 } as const;
  const when = (s: string) => new Date(s).toLocaleString();
  return (
    <div style={{ maxWidth: 560 }}>
      <p style={{ marginTop: 0 }}>Nothing is sent until you press <b>Approve &amp; schedule</b>. Emails then go out one at a time, 1-3 minutes apart, inside your window.</p>
      <div style={{ ...box, display: "grid", gap: 8 }}>
        <label>Daily limit (1-100)
          <input type="number" min={1} max={100} value={limit} onChange={(e) => setLimit(Number(e.target.value))} style={{ marginLeft: 8, width: 70 }} />
        </label>
        <label>Sending window
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} style={{ marginLeft: 8 }} /> to{" "}
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <div style={{ color: "#666" }}>Time zone: {tz || "..."}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={approve} disabled={busy}>Approve &amp; schedule</button>
          <button onClick={pause} disabled={busy || status !== "sending"}>Pause</button>
          <button onClick={resume} disabled={busy || status === "sending" || status === "done"}>Resume</button>
        </div>
        {msg && <div role="alert" style={{ color: "#b00020" }}>{msg}</div>}
        {result && <div>Queued {result.queued}, skipped {result.skipped}. First send {when(result.firstSendAt)}, last {when(result.lastSendAt)}.</div>}
      </div>
      <div style={box}>
        <b>Status: {status || "..."}</b>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 8 }}>
          {STATUSES.map((s) => <span key={s}>{s}: {counts[s] ?? 0}</span>)}
        </div>
      </div>
    </div>
  );
}

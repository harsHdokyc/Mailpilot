"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { parseRecipientsInput, type ParseResult } from "@mailpilot/shared/src/recipients";

const MAX = 500;

type Row = { id: string; email: string; first_name: string | null; company: string | null; status: string; attempts: number | null };

export function RecipientsTab({ campaignId }: { campaignId: string }) {
  const [supabase] = useState(() => createClient());
  const [rows, setRows] = useState<Row[] | null>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<ParseResult | null>(null);
  const [msg, setMsg] = useState<{ error?: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("recipients")
      .select("id,email,first_name,company,status,attempts")
      .eq("campaign_id", campaignId)
      .order("email");
    if (error) setMsg({ error: true, text: `Could not load recipients: ${error.message}` });
    else setRows(data as Row[]);
  }, [supabase, campaignId]);

  useEffect(() => { void load(); }, [load]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) { setText(await f.text()); setResult(null); }
  }

  async function check() {
    setMsg(null);
    setBusy(true);
    try {
      const { data: bl, error } = await supabase.from("block_list").select("email");
      if (error) throw new Error(error.message);
      const existingList = rows?.map((r) => r.email.toLowerCase()) ?? [];
      setResult(parseRecipientsInput(text, {
        max: Math.max(0, MAX - existingList.length),
        existing: new Set(existingList),
        blocked: new Set((bl ?? []).map((b) => b.email.toLowerCase())),
      }));
    } catch (err) {
      setMsg({ error: true, text: `Check failed: ${(err as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!result?.kept.length) return;
    setMsg(null);
    setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");
      const all = result.kept.map((r) => ({ campaign_id: campaignId, user_id: user.id, ...r }));
      for (let i = 0; i < all.length; i += 100) {
        const { error } = await supabase
          .from("recipients")
          .upsert(all.slice(i, i + 100), { onConflict: "campaign_id,email", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
      }
      setMsg({ text: `Saved ${all.length} recipients.` });
      setText("");
      setResult(null);
      await load();
    } catch (err) {
      setMsg({ error: true, text: `Save failed: ${(err as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    const { error } = await supabase.from("recipients").delete().eq("id", id).eq("status", "pending");
    if (error) setMsg({ error: true, text: `Delete failed: ${error.message}` });
    else await load();
  }

  const full = (rows?.length ?? 0) >= MAX;

  return (
    <section>
      <h2>Add recipients</h2>
      <p style={{ color: "#666" }}>
        Paste emails (comma, semicolon, space or newline separated) or CSV with an <code>email</code> header
        (optional: first_name, company, role, custom_note). Max {MAX} per campaign.
      </p>
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setResult(null); }}
        rows={6}
        style={{ width: "100%", boxSizing: "border-box" }}
        aria-label="Recipients"
      />
      <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}>
        <input type="file" accept=".csv,text/csv,.txt" onChange={onFile} aria-label="CSV file" />
        <button type="button" onClick={check} disabled={busy || !text.trim() || full}>Check</button>
      </div>
      {full && <p>This campaign already has {MAX} recipients.</p>}
      {msg && <p role="status" style={{ color: msg.error ? "crimson" : "green" }}>{msg.text}</p>}
      {result && (
        <div>
          <ul>
            <li>Kept: {result.kept.length}</li>
            <li>Invalid: {result.invalid.length}{result.invalid.length > 0 && ` (${result.invalid.slice(0, 5).join(", ")}${result.invalid.length > 5 ? ", ..." : ""})`}</li>
            <li>Duplicates removed: {result.duplicates}</li>
            <li>Blocked: {result.blocked}</li>
            <li>Over limit: {result.overLimit}</li>
          </ul>
          <button type="button" onClick={save} disabled={busy || !result.kept.length}>
            Save {result.kept.length} recipients
          </button>
        </div>
      )}

      <h2>Recipients ({rows?.length ?? 0}/{MAX})</h2>
      {rows === null ? <p>Loading...</p> : rows.length === 0 ? <p>No recipients yet.</p> : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left" }}><th>Email</th><th>Name</th><th>Company</th><th>Status</th><th>Count</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={{ borderTop: "1px solid #eee" }}>
                <td>{r.email}</td><td>{r.first_name}</td><td>{r.company}</td><td>{r.status}</td><td>{r.attempts ?? 0}</td>
                <td>{r.status === "pending" && <button type="button" onClick={() => remove(r.id)}>Delete</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

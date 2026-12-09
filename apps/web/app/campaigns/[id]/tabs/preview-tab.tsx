"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { validateEmail, type ValidateRules } from "@mailpilot/shared";

type Row = { id: string; email: string; variant: "A" | "B" | null; subject: string | null; body: string | null; status: string; edited: boolean; issues: string[] | null; first_name: string | null; company: string | null };

export function PreviewTab({ campaignId }: { campaignId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [template, setTemplate] = useState<string | null>(null);
  const [rules, setRules] = useState<ValidateRules | undefined>();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ subject: "", body: "" });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = createClient();
    const [r, c] = await Promise.all([
      db.from("recipients").select("id, email, variant, subject, body, status, edited, issues, first_name, company").eq("campaign_id", campaignId).not("subject", "is", null).order("email"),
      db.from("campaigns").select("templates(slug, description, rules)").eq("id", campaignId).maybeSingle(),
    ]);
    if (r.error) return setError(r.error.message);
    setRows((r.data ?? []) as Row[]);
    const t = (c.data as { templates?: { slug: string; description: string; rules?: ValidateRules } | null } | null)?.templates;
    setRules(t?.rules);
    setTemplate(t ? `${t.slug}: ${t.description}` : null);
  }, [campaignId]);
  useEffect(() => { void load(); }, [load]);

  async function save(id: string) {
    const subject = draft.subject.trim();
    const body = draft.body.trim();
    if (!subject || !body) return setError("Subject and body cannot be empty.");
    const row = rows?.find((r) => r.id === id);
    const issues = validateEmail({ subject, body, row: { first_name: row?.first_name, company: row?.company }, rules }).issues; // same checks the Send step re-runs
    const { error } = await createClient().from("recipients").update({ subject, body, edited: true, issues }).eq("id", id);
    if (error) return setError(error.message);
    setError(null);
    setEditing(null);
    await load();
  }
  async function remove(id: string) {
    const { error } = await createClient().from("recipients").delete().eq("id", id).eq("status", "pending");
    if (error) setError(error.message);
    await load();
  }

  if (error && !rows) return <p role="alert" style={{ color: "crimson" }}>{error}</p>;
  if (!rows) return <p>Loading…</p>;
  const count = (v: "A" | "B") => rows.filter((r) => r.variant === v).length;
  const flagged = rows.filter((r) => (r.issues ?? []).length > 0).length;

  return (
    <section>
      <h2>Preview</h2>
      <p style={{ color: "#555" }}>Nothing is sent until you approve on the Send tab.</p>
      {template && <p>Template: <b>{template}</b></p>}
      {rows.length === 0 ? (
        <p>No emails yet. Add recipients, then describe your goal in the Chat tab.</p>
      ) : (
        <p>{rows.length} emails · version A: {count("A")} · version B: {count("B")}{flagged ? ` · ${flagged} need a look` : ""}</p>
      )}
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      {rows.map((r) => (
        <article key={r.id} style={{ border: "1px solid #ddd", padding: 10, margin: "8px 0" }}>
          <header style={{ display: "flex", justifyContent: "space-between" }}>
            <span><b>{r.email}</b> · version {r.variant ?? "?"}{r.edited ? " · edited by you" : ""}</span>
            <span>
              {r.status === "pending" && editing !== r.id && (
                <>
                  <button onClick={() => { setEditing(r.id); setDraft({ subject: r.subject ?? "", body: r.body ?? "" }); }}>Edit</button>{" "}
                  <button onClick={() => remove(r.id)}>Delete</button>
                </>
              )}
              {r.status !== "pending" && <small>{r.status}</small>}
            </span>
          </header>
          {(r.issues ?? []).length > 0 && <p style={{ color: "#a60" }}>Check: {(r.issues ?? []).join("; ")}</p>}
          {editing === r.id ? (
            <>
              <input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} style={{ width: "100%" }} aria-label="Subject" />
              <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={10} style={{ width: "100%" }} aria-label="Body" />
              <button onClick={() => save(r.id)}>Save</button> <button onClick={() => setEditing(null)}>Cancel</button>
            </>
          ) : (
            <>
              <p><b>{r.subject}</b></p>
              <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", margin: 0 }}>{r.body}</pre>
            </>
          )}
        </article>
      ))}
    </section>
  );
}

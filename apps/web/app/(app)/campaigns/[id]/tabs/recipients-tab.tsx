"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { parseRecipientsInput, type ParseResult } from "@mailpilot/shared/src/recipients";
import { blockListOptions, qk, recipientsOptions } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const MAX = 500;

export function RecipientsTab({ campaignId }: { campaignId: string }) {
  const qc = useQueryClient();
  const { data: rows, error: loadError } = useQuery(recipientsOptions(campaignId));
  const [text, setText] = useState("");
  const [result, setResult] = useState<ParseResult | null>(null);
  const [msg, setMsg] = useState<{ error?: boolean; text: string } | null>(null);

  // Recipients feed the tracking list and the "ready to send" count, so those refetch too.
  const invalidate = () =>
    Promise.all([recipientsOptions(campaignId).queryKey, qk.tracking(campaignId), qk.sendReady(campaignId)].map((queryKey) => qc.invalidateQueries({ queryKey })));

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) { setText(await f.text()); setResult(null); }
  }

  const check = useMutation({
    mutationFn: async () => {
      const blocked = await qc.fetchQuery(blockListOptions());
      const existingList = rows?.map((r) => r.email.toLowerCase()) ?? [];
      return parseRecipientsInput(text, { max: Math.max(0, MAX - existingList.length), existing: new Set(existingList), blocked: new Set(blocked) });
    },
    onMutate: () => setMsg(null),
    onSuccess: setResult,
    onError: (err) => setMsg({ error: true, text: `Check failed: ${err.message}` }),
  });

  const save = useMutation({
    mutationFn: async (kept: ParseResult["kept"]) => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not signed in");
      const all = kept.map((r) => ({ campaign_id: campaignId, user_id: user.id, ...r }));
      for (let i = 0; i < all.length; i += 100) {
        const { error } = await supabase.from("recipients").upsert(all.slice(i, i + 100), { onConflict: "campaign_id,email", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
      }
      return all.length;
    },
    onMutate: () => setMsg(null),
    onSuccess: async (n) => { setMsg({ text: `Saved ${n} recipients.` }); setText(""); setResult(null); await invalidate(); },
    onError: (err) => setMsg({ error: true, text: `Save failed: ${err.message}` }),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await createClient().from("recipients").delete().eq("id", id).eq("status", "pending");
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
    onError: (err) => setMsg({ error: true, text: `Delete failed: ${err.message}` }),
  });

  const busy = check.isPending || save.isPending;
  const full = (rows?.length ?? 0) >= MAX;

  const h2 = "font-serif text-[clamp(26px,3vw,34px)] leading-[1.1] tracking-tight";
  const pill = "inline-flex items-center gap-2 rounded-full border border-foreground px-4 py-2 text-sm font-medium transition-colors hover:bg-foreground hover:text-background disabled:opacity-40";
  return (
    <section className="max-w-[1080px] space-y-14">
      <div>
        <h2 className={h2}>Add recipients</h2>
        <p className="mt-3 max-w-[640px] text-sm leading-relaxed text-ink2">
          Paste emails (comma, semicolon, space or newline separated) or CSV with an <code className="rounded bg-muted px-1 font-mono text-xs">email</code> header
          (optional: first_name, company, role, custom_note). Max {MAX} per campaign.
        </p>
        <div className="sheet-paper mt-5 p-4 sm:p-5">
          <Textarea value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} rows={7} aria-label="Recipients" placeholder="ana@cafe.in, ben@bistro.in&#10;or a CSV: email,first_name,company" className="min-h-40 resize-y border-0 bg-transparent dark:bg-transparent font-mono text-sm shadow-none focus-visible:ring-0" />
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <Input type="file" accept=".csv,text/csv,.txt" onChange={onFile} aria-label="CSV file" className="max-w-xs" />
            <Button type="button" variant="outline" className={`${pill} ml-auto h-auto`} onClick={() => check.mutate()} loading={check.isPending} disabled={busy || !text.trim() || full}>{check.isPending ? "Checking…" : "Check"}</Button>
          </div>
        </div>
        {full && <p className="mt-3 text-sm">This campaign already has {MAX} recipients.</p>}
        {msg && <p role="status" className={msg.error ? "mt-3 text-sm text-destructive" : "mt-3 text-sm"}>{msg.text}</p>}
        {result && (
          <div className="mt-5 grid gap-6 border-t border-foreground pt-5 sm:grid-cols-[1fr_auto] sm:items-end" aria-live="polite">
            <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-5">
              {([["Kept", result.kept.length], ["Invalid", result.invalid.length], ["Duplicates removed", result.duplicates], ["Blocked", result.blocked], ["Over limit", result.overLimit]] as const).map(([k, v]) => (
                <div key={k}><dt className="eyebrow">{k}</dt><dd className="mt-1.5 font-serif text-[34px] leading-none">{v}</dd></div>
              ))}
              {result.invalid.length > 0 && <dd className="col-span-full -mt-1 font-mono text-xs text-ink3 [overflow-wrap:anywhere]">Invalid: {result.invalid.slice(0, 5).join(", ")}{result.invalid.length > 5 ? ", ..." : ""}</dd>}
            </dl>
            <Button type="button" className="h-auto rounded-full bg-foreground px-[18px] py-2.5 text-sm font-medium text-background" onClick={() => save.mutate(result.kept)} loading={save.isPending} disabled={busy || !result.kept.length}>
              {save.isPending ? "Saving…" : <>Save {result.kept.length} recipients <span className="text-signal">→</span></>}
            </Button>
          </div>
        )}
      </div>

      <div>
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className={h2}>Recipients</h2>
          <span className="eyebrow">{rows?.length ?? 0} / {MAX}</span>
        </div>
        {loadError ? <p className="text-sm text-destructive">Could not load recipients: {loadError.message}</p>
          : !rows ? <RecipientsListSkeleton />
          : rows.length === 0 ? <p className="sheet-paper p-6 font-serif text-2xl text-ink3">No recipients yet. Paste a few above.</p> : (
          <ul className="border-t border-foreground" aria-label="Recipients list">
            {rows.map((r) => (
              <li key={r.id} className="ledger-row grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 border-b border-border py-2 pr-1.5 md:grid-cols-[minmax(0,1.6fr)_1fr_1fr_130px_90px]">
                <span className="min-w-0 truncate font-mono text-sm" title={r.email}>{r.email}</span>
                <span className="truncate text-sm max-md:hidden">{r.first_name}</span>
                <span className="truncate text-sm text-ink2 max-md:hidden">{r.company}</span>
                <span className="flex items-center text-sm max-md:hidden"><i className={`glyph ${GLYPH[r.status] ?? "glyph-attn"}`} />{r.status}</span>
                <span className="flex items-center justify-end gap-3">
                  {(r.attempts ?? 0) > 0 && <span className="eyebrow" title="Send attempts">x{r.attempts}</span>}
                  {r.status === "pending" && <button type="button" className="rounded-full border border-input px-3 py-1 text-[13px] text-ink2 hover:border-foreground hover:text-foreground disabled:opacity-50" onClick={() => remove.mutate(r.id)} disabled={remove.isPending} aria-busy={(remove.isPending && remove.variables === r.id) || undefined} aria-label={`Delete ${r.email}`}>{remove.isPending && remove.variables === r.id ? "Deleting…" : "Delete"}</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const GLYPH: Record<string, string> = { pending: "glyph-sched", queued: "glyph-sched", sent: "glyph-sent", replied: "glyph-replied", failed: "glyph-fail", bounced: "glyph-fail" };

function RecipientsListSkeleton() {
  return <div className="border-t border-foreground">{Array.from({ length: 4 }, (_, i) => <div key={i} className="flex h-14 items-center border-b border-border"><div className="h-3 w-1/3 animate-pulse rounded-sm bg-nude" /></div>)}</div>;
}

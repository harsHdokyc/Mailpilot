"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { parseRecipientsInput, type ParseResult } from "@mailpilot/shared/src/recipients";
import { blockListOptions, qk, recipientsOptions } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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

  return (
    <section className="space-y-6">
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Add recipients</h2>
        <p className="text-sm text-muted-foreground">
          Paste emails (comma, semicolon, space or newline separated) or CSV with an <code className="rounded bg-muted px-1 text-xs">email</code> header
          (optional: first_name, company, role, custom_note). Max {MAX} per campaign.
        </p>
        <Textarea value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} rows={6} aria-label="Recipients" />
        <div className="flex items-center gap-3">
          <Input type="file" accept=".csv,text/csv,.txt" onChange={onFile} aria-label="CSV file" className="max-w-xs" />
          <Button type="button" variant="outline" onClick={() => check.mutate()} disabled={busy || !text.trim() || full}>Check</Button>
        </div>
        {full && <p className="text-sm">This campaign already has {MAX} recipients.</p>}
        {msg && <p role="status" className={msg.error ? "text-sm text-destructive" : "text-sm"}>{msg.text}</p>}
        {result && (
          <div className="space-y-3 rounded-md border p-4 text-sm">
            <ul className="list-inside list-disc">
              <li>Kept: {result.kept.length}</li>
              <li>Invalid: {result.invalid.length}{result.invalid.length > 0 && ` (${result.invalid.slice(0, 5).join(", ")}${result.invalid.length > 5 ? ", ..." : ""})`}</li>
              <li>Duplicates removed: {result.duplicates}</li>
              <li>Blocked: {result.blocked}</li>
              <li>Over limit: {result.overLimit}</li>
            </ul>
            <Button type="button" onClick={() => save.mutate(result.kept)} disabled={busy || !result.kept.length}>
              Save {result.kept.length} recipients
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Recipients ({rows?.length ?? 0}/{MAX})</h2>
        {loadError ? <p className="text-sm text-destructive">Could not load recipients: {loadError.message}</p>
          : !rows ? <RecipientsListSkeleton />
          : rows.length === 0 ? <p className="text-sm text-muted-foreground">No recipients yet.</p> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>Email</TableHead><TableHead>Name</TableHead><TableHead>Company</TableHead><TableHead>Status</TableHead><TableHead>Count</TableHead><TableHead /></TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.email}</TableCell><TableCell>{r.first_name}</TableCell><TableCell>{r.company}</TableCell><TableCell>{r.status}</TableCell><TableCell>{r.attempts ?? 0}</TableCell>
                  <TableCell className="text-right">{r.status === "pending" && <Button type="button" size="sm" variant="outline" onClick={() => remove.mutate(r.id)} disabled={remove.isPending}>Delete</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </section>
  );
}

function RecipientsListSkeleton() {
  return <div className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>;
}

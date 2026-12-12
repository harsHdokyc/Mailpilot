"use client";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { qk, statsOptions, statusOptions, trackingOptions } from "@/lib/queries";
import { countRows, filterRows, pinAttention, type Filter } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { CountsStrip } from "@/components/tracking/counts-strip";
import { Ledger } from "@/components/tracking/ledger";
import { Duel } from "@/components/tracking/duel";
import { Spinner } from "@/components/ui/button";

const FILTERS: [Filter, string][] = [["all", "All"], ["replied", "Replied"], ["sent", "Sent"], ["scheduled", "Scheduled"], ["attention", "Needs attention"]];

export function TrackingTab({ campaignId }: { campaignId: string }) {
  const qc = useQueryClient();
  const { data: rows, error, dataUpdatedAt } = useQuery(trackingOptions(campaignId));
  const { data: stats } = useQuery(statsOptions(campaignId));
  const { data: status = "" } = useQuery(statusOptions(campaignId));
  const [filter, setFilter] = useState<Filter>("all");
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(t); }, []);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await createClient().from("recipients").delete().eq("id", id).eq("status", "pending");
      if (e) throw new Error(e.message);
    },
    // A held email is a recipient row: refresh tracking, the recipients list and the ready/held counts.
    onSuccess: () => { for (const queryKey of [qk.tracking(campaignId), qk.recipients(campaignId), qk.sendReady(campaignId), qk.held(campaignId)]) void qc.invalidateQueries({ queryKey }); },
  });

  const pause = useMutation({
    mutationFn: async () => {
      const { error: e } = await createClient().from("campaigns").update({ status: "paused" }).eq("id", campaignId);
      if (e) throw new Error(e.message);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.status(campaignId) }),
  });

  if (error) return <p role="alert" className="text-sm text-destructive">{error.message}</p>;
  if (!rows) return <TrackingSkeleton />;

  const counts = countRows(rows);
  const shown = pinAttention(filterRows(rows, filter));
  const ago = Math.max(0, Math.round((tick - dataUpdatedAt) / 1000));
  const err = remove.error?.message ?? pause.error?.message;

  return (
    <section className="space-y-10">
      <h2 className="sr-only">Tracking</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-ink2">No recipients yet. Add them on the Recipients tab.</p>
      ) : (
        <div>
          <CountsStrip c={counts} canRead={stats?.canRead !== false} />
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5">
            <div role="group" aria-label="Filter emails" className="flex flex-wrap gap-x-5 gap-y-1">
              {FILTERS.map(([k, label]) => (
                <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                  className={cn("border-b-2 py-1 text-sm transition-colors", filter === k ? "border-signal text-foreground" : "border-transparent text-ink2 hover:text-foreground")}>{label}</button>
              ))}
            </div>
            <div className="flex items-center gap-4">
              <span className="eyebrow flex items-center"><i className="glyph glyph-live" aria-hidden />Live · updated {ago}s ago</span>
              {status === "sending" && <button type="button" onClick={() => pause.mutate()} disabled={pause.isPending} aria-busy={pause.isPending || undefined} className="inline-flex items-center gap-2 rounded-full border border-foreground px-4 py-2 font-mono text-[11px] uppercase tracking-[0.09em] hover:bg-foreground hover:text-background disabled:cursor-wait disabled:opacity-60">{pause.isPending ? <><Spinner className="size-3" />Pausing…</> : "Pause queue"}</button>}
              {status === "paused" && <span className="eyebrow">Queue paused</span>}
            </div>
          </div>
          {err && <p role="alert" className="pb-3 text-sm text-destructive">{err}</p>}
          {shown.length ? <Ledger rows={shown} onDelete={(id) => remove.mutate(id)} deleting={remove.isPending ? remove.variables : null} /> : <p className="border-t border-foreground py-8 text-sm text-ink2">Nothing in this view.</p>}
        </div>
      )}
      <Duel rows={stats?.rows ?? []} canRead={stats?.canRead !== false} />
    </section>
  );
}

function TrackingSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-5 w-2/3" />
      {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 w-full" />)}
    </div>
  );
}

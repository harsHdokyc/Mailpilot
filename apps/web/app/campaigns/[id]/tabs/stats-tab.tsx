"use client";
import { useQuery } from "@tanstack/react-query";
import { statsOptions } from "@/lib/queries";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function StatsTab({ campaignId }: { campaignId: string }) {
  const { data, error } = useQuery(statsOptions(campaignId));

  if (error) return <p role="alert" className="text-sm text-destructive">{error.message}</p>;
  if (!data) return <div className="space-y-2"><Skeleton className="h-6 w-24" /><Skeleton className="h-24 w-full" /></div>;

  const { rows, canRead } = data;
  const total = rows.reduce((a, r) => ({ sent: a.sent + r.sent, replied: a.replied + r.replied, bounced: a.bounced + r.bounced }), { sent: 0, replied: 0, bounced: 0 });
  const pct = (r: { sent: number; replied: number }) => (r.sent ? `${((r.replied / r.sent) * 100).toFixed(1)}%` : "-");
  const best = [...rows].filter((r) => r.sent >= 20).sort((a, b) => b.replied / b.sent - a.replied / a.sent)[0];

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Results</h2>
      {canRead === false && <p className="text-sm text-muted-foreground">Connect read access in Settings to track replies. Reply numbers stay at 0 until then.</p>}
      {total.sent === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing sent yet. Start sending on the Send tab.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow><TableHead>Version</TableHead><TableHead>Sent</TableHead><TableHead>Replied</TableHead><TableHead>Bounced</TableHead><TableHead>Reply rate</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {[...rows].sort((a, b) => (a.variant ?? "").localeCompare(b.variant ?? "")).map((r) => (
              <TableRow key={r.variant ?? "none"}>
                <TableCell>{r.variant ?? "?"}</TableCell><TableCell>{r.sent}</TableCell><TableCell>{r.replied}</TableCell><TableCell>{r.bounced}</TableCell>
                <TableCell>{pct(r)} <span className="text-xs text-muted-foreground">(n={r.sent})</span></TableCell>
              </TableRow>
            ))}
            <TableRow className="font-semibold">
              <TableCell>All</TableCell><TableCell>{total.sent}</TableCell><TableCell>{total.replied}</TableCell><TableCell>{total.bounced}</TableCell>
              <TableCell>{pct(total)} <span className="text-xs font-normal text-muted-foreground">(n={total.sent})</span></TableCell>
            </TableRow>
          </TableBody>
        </Table>
      )}
      {total.sent > 0 && (
        <p className="text-sm text-muted-foreground">
          {best ? `Version ${best.variant} leads so far.` : "Too few emails per version (under 20) to call a winner yet."}
        </p>
      )}
    </section>
  );
}

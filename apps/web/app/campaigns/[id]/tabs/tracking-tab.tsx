"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { qk, trackingOptions, type TrackingRow as Row } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatsTab } from "./stats-tab";

const at = (s: string | null | undefined) => (s ? new Date(s).toLocaleString() : "");
const firstMsg = (r: Row, dir: string) => r.messages.filter((m) => m.direction === dir).map((m) => m.created_at).sort()[0];

const BAD = "text-destructive";
const OK = "text-green-700";
const MUTED = "text-muted-foreground";

// One plain-language status + time per email.
function describe(r: Row): { label: string; cls: string; time: string } {
  if (r.status === "pending") {
    return r.issues?.length ? { label: "Needs attention", cls: BAD, time: "" } : { label: "Written, not sent yet", cls: MUTED, time: "" };
  }
  switch (r.status) {
    case "approved": return { label: "Waiting to be scheduled", cls: MUTED, time: "" };
    case "queued": return { label: "Scheduled", cls: MUTED, time: at(r.send_after) };
    case "sending": return { label: "Sending", cls: MUTED, time: "" };
    case "sent": return { label: "Sent", cls: "", time: at(firstMsg(r, "out") ?? r.send_after) };
    case "replied": return { label: "Replied", cls: OK, time: at(firstMsg(r, "in")) };
    case "bounced": return { label: "Bounced", cls: BAD, time: at(firstMsg(r, "in") ?? firstMsg(r, "out")) };
    case "failed": return { label: "Failed", cls: BAD, time: "" };
    case "skipped": return { label: "Skipped (opted out earlier)", cls: MUTED, time: "" };
    default: return { label: r.status, cls: MUTED, time: "" };
  }
}

export function TrackingTab({ campaignId }: { campaignId: string }) {
  const qc = useQueryClient();
  const { data: rows, error } = useQuery(trackingOptions(campaignId));

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await createClient().from("recipients").delete().eq("id", id).eq("status", "pending");
      if (e) throw new Error(e.message);
    },
    // A held email is a recipient row: refresh tracking, the recipients list and the ready count.
    onSuccess: () => { for (const queryKey of [qk.tracking(campaignId), qk.recipients(campaignId), qk.sendReady(campaignId)]) void qc.invalidateQueries({ queryKey }); },
  });

  if (error) return <p role="alert" className="text-sm text-destructive">{error.message}</p>;
  if (!rows) return <TrackingSkeleton />;

  const n = (f: (r: Row) => boolean) => rows.filter(f).length;
  const summary = [
    ["Sent", n((r) => ["sent", "replied", "bounced"].includes(r.status))],
    ["Replied", n((r) => r.status === "replied")],
    ["Bounced", n((r) => r.status === "bounced")],
    ["Waiting", n((r) => ["approved", "queued", "sending"].includes(r.status))],
    ["Needs attention", n((r) => r.status === "pending" && !!r.issues?.length)],
  ] as const;

  return (
    <section className="space-y-6">
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Tracking</h2>
        {remove.error && <p role="alert" className="text-sm text-destructive">{remove.error.message}</p>}
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No recipients yet. Add them on the Recipients tab.</p>
        ) : (
          <>
            <p className="flex flex-wrap gap-5 text-sm">{summary.map(([k, v]) => <span key={k}><b>{v}</b> <span className="text-muted-foreground">{k}</span></span>)}</p>
            <Table>
              <TableHeader><TableRow><TableHead>To</TableHead><TableHead>Subject</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const d = describe(r);
                  return (
                    <TableRow key={r.id} className="align-top">
                      <TableCell>{r.email}</TableCell>
                      <TableCell className="whitespace-normal">
                        {r.subject ? (
                          <details>
                            <summary className="cursor-pointer">{r.subject}</summary>
                            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm">{r.body}</pre>
                          </details>
                        ) : <span className="text-muted-foreground">not written yet</span>}
                        {r.status === "pending" && r.issues?.length ? <div className="text-xs text-destructive">{r.issues.join("; ")}</div> : null}
                      </TableCell>
                      <TableCell><span className={d.cls}>{d.label}</span>{d.time && <div className="text-xs text-muted-foreground">{d.time}</div>}</TableCell>
                      <TableCell className="text-right">{r.status === "pending" && <Button type="button" size="sm" variant="outline" onClick={() => remove.mutate(r.id)} disabled={remove.isPending}>Delete</Button>}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </>
        )}
      </div>
      <StatsTab campaignId={campaignId} />
    </section>
  );
}

function TrackingSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-7 w-28" />
      <Skeleton className="h-5 w-2/3" />
      {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
    </div>
  );
}

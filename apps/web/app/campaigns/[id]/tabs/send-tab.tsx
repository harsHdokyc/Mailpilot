"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { apiMessage } from "@/lib/report-client-error";
import { qk, sendReadyOptions, statusOptions, timezoneOptions } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Result = { queued: number; held: number; skipped: number; firstSendAt: string; lastSendAt: string };
const GAPS = [2, 3, 5, 10];
const when = (s: string) => new Date(s).toLocaleString();

export function SendTab({ campaignId }: { campaignId: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [startAt, setStartAt] = useState("");
  const [gap, setGap] = useState(3);
  const [limit, setLimit] = useState(30);
  const [useWindow, setUseWindow] = useState(false);
  const [wStart, setWStart] = useState("09:00");
  const [wEnd, setWEnd] = useState("18:00");
  const [info, setInfo] = useState("");
  const [localError, setLocalError] = useState("");

  const { data: ready = 0 } = useQuery(sendReadyOptions(campaignId));
  const { data: status = "" } = useQuery(statusOptions(campaignId));
  // Only needed to label the sending-window hours, so fetch it only once that option is on.
  const { data: tz } = useQuery({ ...timezoneOptions(), enabled: useWindow });

  // Sending/pausing changes the campaign status and every recipient's state.
  const afterChange = () => {
    for (const queryKey of [qk.status(campaignId), qk.sendReady(campaignId), qk.tracking(campaignId), qk.recipients(campaignId)]) void qc.invalidateQueries({ queryKey });
    router.refresh(); // the server-rendered status line in the page header
  };

  const post = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const res = await fetch(`/api/campaigns/${campaignId}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(apiMessage(j, `error ${res.status}`));
      return j as Result;
    },
    onMutate: () => { setInfo(""); setLocalError(""); },
    onSettled: afterChange,
  });

  const pause = useMutation({
    mutationFn: async () => {
      const { error } = await createClient().from("campaigns").update({ status: "paused" }).eq("id", campaignId);
      if (error) throw new Error(error.message);
    },
    onMutate: () => { post.reset(); setInfo(""); setLocalError(""); },
    onSuccess: () => setInfo("Paused. The sender stops within a minute."),
    onSettled: afterChange,
  });

  const busy = post.isPending || pause.isPending;
  const msg = localError || post.error?.message || pause.error?.message || "";
  const result = post.data;

  function send() {
    if (mode === "schedule" && !startAt) { setLocalError("Pick a start date and time."); return; }
    post.mutate({
      mode, gapMin: gap, dailyLimit: limit,
      ...(mode === "schedule" ? { startAt: new Date(startAt).toISOString() } : {}),
      ...(useWindow ? { windowStart: wStart, windowEnd: wEnd } : {}),
    });
  }

  const started = status === "sending" || status === "paused" || status === "done";
  return (
    <div className="max-w-xl space-y-4">
      <h2 className="text-lg font-semibold">Send</h2>
      {status === "done" ? (
        <p className="text-sm">All emails for this campaign have been sent. See the Tracking tab.</p>
      ) : (
        <p className="text-sm text-muted-foreground">{ready ? `${ready} email${ready === 1 ? "" : "s"} written and ready.` : "No emails written yet. Describe your offer in the Chat tab first."} Emails that fail the quality check are held back and listed on the Tracking tab.</p>
      )}

      {status !== "done" && (
        <div className="space-y-4 rounded-md border p-4">
          <div className="space-y-2">
            <RadioGroup value={mode} onValueChange={(v) => setMode(v as "now" | "schedule")} className="flex gap-6">
              <div className="flex items-center gap-2"><RadioGroupItem value="now" id="mode-now" /><Label htmlFor="mode-now">Send now</Label></div>
              <div className="flex items-center gap-2"><RadioGroupItem value="schedule" id="mode-schedule" /><Label htmlFor="mode-schedule">Schedule</Label></div>
            </RadioGroup>
            {mode === "schedule" && (
              <div className="flex items-center gap-2">
                <Label htmlFor="start-at">Start at</Label>
                <Input id="start-at" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} className="w-auto" />
              </div>
            )}
          </div>

          <div className="space-y-1">
            <Label>Gap between emails
              <Select value={String(gap)} onValueChange={(v) => setGap(Number(v))}>
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>{GAPS.map((g) => <SelectItem key={g} value={String(g)}>{g} minutes</SelectItem>)}</SelectContent>
              </Select>
            </Label>
            <p className="text-xs text-muted-foreground">Slightly randomised. 2+ minutes and a modest daily limit keep a Gmail account out of spam.</p>
          </div>

          <div className="flex items-center gap-2">
            <Label htmlFor="daily-limit">Daily limit</Label>
            <Input id="daily-limit" type="number" min={1} max={100} value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="w-20" />
            <span className="text-sm text-muted-foreground">emails per day (1-100)</span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox id="use-window" checked={useWindow} onCheckedChange={(c) => setUseWindow(c === true)} />
              <Label htmlFor="use-window">Only send during certain hours</Label>
            </div>
            {useWindow && (
              <div className="flex items-center gap-2 text-sm">
                <Input type="time" value={wStart} onChange={(e) => setWStart(e.target.value)} className="w-auto" aria-label="Window start" />
                to
                <Input type="time" value={wEnd} onChange={(e) => setWEnd(e.target.value)} className="w-auto" aria-label="Window end" />
                <span className="text-muted-foreground">{tz || "..."} time</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={send} disabled={busy || !ready}>{mode === "now" ? "Send now" : "Schedule"}</Button>
            {started && <Button variant="outline" onClick={() => pause.mutate()} disabled={busy || status !== "sending"}>Pause</Button>}
            {started && <Button variant="outline" onClick={() => post.mutate({ resume: true })} disabled={busy || status === "sending"}>Resume</Button>}
          </div>
          {msg && <p role="alert" className="text-sm text-destructive">{msg}</p>}
          {info && <p role="status" className="text-sm">{info}</p>}
        </div>
      )}

      {result && (
        <div className="space-y-1 rounded-md border p-4 text-sm">
          <p>Queued {result.queued} email{result.queued === 1 ? "" : "s"}. First goes out {when(result.firstSendAt)}, last {when(result.lastSendAt)}.</p>
          {result.held > 0 && <p className="text-destructive">{result.held} held back for a quality problem.</p>}
          {result.skipped > 0 && <p className="text-muted-foreground">{result.skipped} skipped (opted out earlier).</p>}
          <p><Link href={`/campaigns/${campaignId}?tab=tracking`} className="underline underline-offset-4">Open Tracking</Link></p>
        </div>
      )}
      <p className="text-sm text-muted-foreground">Campaign status: {status || "..."}</p>
    </div>
  );
}

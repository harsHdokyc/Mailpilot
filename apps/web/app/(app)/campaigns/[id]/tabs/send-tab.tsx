"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { apiMessage } from "@/lib/report-client-error";
import { gmailOkOptions, heldOptions, qk, sendReadyOptions, statusOptions, timezoneOptions } from "@/lib/queries";
import { planSend } from "@/lib/send-plan";
import { Sentence, type SendSettings } from "@/components/send/sentence";
import { Projection } from "@/components/send/projection";
import { HoldButton } from "@/components/send/hold-button";
import { Button } from "@/components/ui/button";

type Result = { queued: number; held: number; skipped: number; firstSendAt: string; lastSendAt: string };
const when = (s: string) => new Date(s).toLocaleString();

export function SendTab({ campaignId }: { campaignId: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [s, setS] = useState<SendSettings>({ limit: 30, gap: 3, useWindow: false, wStart: "09:00", wEnd: "18:00", mode: "now", startAt: "" });
  const set = (p: Partial<SendSettings>) => setS((o) => ({ ...o, ...p }));
  const [info, setInfo] = useState("");
  const [localError, setLocalError] = useState("");

  const { data: ready = 0 } = useQuery(sendReadyOptions(campaignId));
  const { data: held = 0 } = useQuery(heldOptions(campaignId));
  const { data: status = "" } = useQuery(statusOptions(campaignId));
  const { data: gmailOk } = useQuery(gmailOkOptions());
  const { data: tz = "Asia/Kolkata" } = useQuery(timezoneOptions());

  // Sending/pausing changes the campaign status and every recipient's state.
  const afterChange = () => {
    for (const queryKey of [qk.status(campaignId), qk.sendReady(campaignId), qk.held(campaignId), qk.tracking(campaignId), qk.recipients(campaignId)]) void qc.invalidateQueries({ queryKey });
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
  const toSend = Math.max(0, ready - held); // approve re-validates, so held is "currently held"

  const startDate = s.mode === "schedule" && s.startAt ? new Date(s.startAt) : undefined;
  const now = useMemo(() => new Date(), [s.limit, s.gap, s.useWindow, s.wStart, s.wEnd, s.mode, s.startAt, toSend]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(
    () => (s.mode === "schedule" && !startDate ? null : planSend({ count: toSend, dailyLimit: s.limit, gapMin: s.gap, windowStart: s.useWindow ? s.wStart : undefined, windowEnd: s.useWindow ? s.wEnd : undefined, timezone: tz, now, startAt: startDate })),
    [toSend, s, tz, now, startDate?.getTime()], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const limitOk = Number.isInteger(s.limit) && s.limit >= 1 && s.limit <= 100;
  const windowOk = !s.useWindow || s.wStart < s.wEnd;
  const reason = !gmailOk && gmailOk !== undefined ? <>Connect Gmail in <Link href="/settings" className="underline underline-offset-4">Settings</Link> before sending.</>
    : ready === 0 ? "No emails written yet. Describe your offer in the Chat tab first."
    : toSend === 0 ? "Nothing is ready: every written email is held back. Fix or delete them on Tracking."
    : !limitOk ? "Daily limit must be a whole number from 1 to 100."
    : !windowOk ? "The sending window must end after it starts."
    : s.mode === "schedule" && !s.startAt ? "Pick a start date and time."
    : null;

  function send() {
    if (s.mode === "schedule" && !s.startAt) { setLocalError("Pick a start date and time."); return; }
    post.mutate({
      mode: s.mode, gapMin: s.gap, dailyLimit: s.limit,
      ...(s.mode === "schedule" ? { startAt: new Date(s.startAt).toISOString() } : {}),
      ...(s.useWindow ? { windowStart: s.wStart, windowEnd: s.wEnd } : {}),
    });
  }

  const started = status === "sending" || status === "paused" || status === "done";
  if (status === "done") {
    return (
      <div className="space-y-3">
        <p className="font-serif text-4xl tracking-tight">All emails for this campaign have been sent.</p>
        <Link href={`/campaigns/${campaignId}?tab=tracking`} className="underline underline-offset-4">Open Tracking</Link>
      </div>
    );
  }

  return (
    <div className="space-y-14">
      <h2 className="sr-only">Send settings</h2>
      <Sentence s={s} set={set} tz={tz} disabled={busy} />

      <div className="grid gap-12 lg:grid-cols-[1fr_minmax(0,420px)]">
        <Projection plan={plan} count={toSend} gap={s.gap} limit={s.limit} tz={tz} now={now} empty={toSend === 0 ? "Nothing to plan yet." : s.mode === "schedule" && !startDate ? "Pick a start date and time to see the plan." : "These settings cannot be planned. Check the sending window."} />

        <section aria-label="Send" className="space-y-6">
          {held > 0 && (
            <div role="note" className="hatch flex gap-3 rounded-sm border border-amber bg-amber-soft/40 p-4 text-sm">
              <i className="glyph glyph-attn mt-1" aria-hidden />
              <div>
                <b>{held} email{held === 1 ? " is" : "s are"} held back.</b>
                <p className="mt-1 text-ink2">{held === 1 ? "It" : "They"} currently fail{held === 1 ? "s" : ""} the quality check (the server checks again when you send). {held === 1 ? "It stays" : "They stay"} on Tracking under Needs attention, where you can delete {held === 1 ? "it" : "them"}.</p>
              </div>
            </div>
          )}
          <HoldButton label={`Hold to send ${toSend} email${toSend === 1 ? "" : "s"}`} onFire={send} disabled={!!reason} reason={reason} pending={post.isPending} />

          {started && (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" className="rounded-full" onClick={() => pause.mutate()} loading={pause.isPending} disabled={busy || status !== "sending"}>{pause.isPending ? "Pausing…" : "Pause"}</Button>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => post.mutate({ resume: true })} loading={post.isPending && !!post.variables?.resume} disabled={busy || status === "sending"}>{post.isPending && post.variables?.resume ? "Resuming…" : "Resume"}</Button>
              <span className="eyebrow">Status · {status}</span>
            </div>
          )}
          {msg && <p role="alert" className="text-sm text-destructive">{msg}</p>}
          {info && <p role="status" className="text-sm">{info}</p>}
          {result && (
            <div role="status" className="sheet-paper space-y-1 p-4 text-sm">
              <p>Queued {result.queued} email{result.queued === 1 ? "" : "s"}. First goes out {when(result.firstSendAt)}, last {when(result.lastSendAt)}.</p>
              {result.held > 0 && <p className="text-amber">{result.held} held back for a quality problem.</p>}
              {result.skipped > 0 && <p className="text-ink2">{result.skipped} skipped (opted out earlier).</p>}
              <p><Link href={`/campaigns/${campaignId}?tab=tracking`} className="underline underline-offset-4">Open Tracking</Link></p>
            </div>
          )}
          {!started && status && <p className="eyebrow">Campaign status · {status}</p>}
        </section>
      </div>
    </div>
  );
}

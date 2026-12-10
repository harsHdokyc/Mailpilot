import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeSchedule } from "@/lib/scheduling";
import { validateEmail, type ValidateRules } from "@mailpilot/shared";
import { addContext, classify, currentRequestId, logger, withLog } from "@/lib/log";

export const runtime = "nodejs";

const log = logger("approve");
// `error` is the human message the UI shows; requestId points at the real cause in logs/combined.log.
const err = (error: string, status: number, extra: Record<string, unknown> = {}) => NextResponse.json({ error, requestId: currentRequestId(), ...extra }, { status });
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

type Body = { resume?: boolean; mode?: "now" | "schedule"; startAt?: string; gapMin?: number; dailyLimit?: number; windowStart?: string; windowEnd?: string };

// "Send": starts (or resumes) a campaign. No preview/approval step: emails that pass validation are queued, emails that fail it are
// held (they stay `pending` with their issues and show as "needs attention" on the Tracking tab).
export const POST = withLog("approve", async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  addContext({ campaignId: id });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return err("unauthorized", 401);
  addContext({ userId: user.id });
  const body = (await request.json().catch(() => ({}))) as Body;
  const resume = body.resume === true;
  const now = new Date();

  const { data: campaign } = await supabase.from("campaigns").select("id,status,daily_limit,window_start,window_end,gap_seconds").eq("id", id).maybeSingle();
  if (!campaign) return err("campaign not found", 404);
  if (campaign.status === "done") return err("campaign is already done", 400);
  const { data: conn } = await supabase.from("gmail_connections").select("status").eq("user_id", user.id).maybeSingle();
  if (!conn || conn.status !== "ok") return err("connect Gmail (status ok) before sending", 400);

  // settings: from the request on a fresh send, from the campaign on resume
  let dailyLimit = campaign.daily_limit ?? 30;
  let windowStart = String(campaign.window_start ?? "00:00").slice(0, 5);
  let windowEnd = String(campaign.window_end ?? "23:59").slice(0, 5);
  let gapSec = campaign.gap_seconds ?? 120;
  let startAt: Date | undefined;
  if (!resume) {
    dailyLimit = Math.floor(Number(body.dailyLimit ?? dailyLimit));
    if (!(dailyLimit >= 1 && dailyLimit <= 100)) return err("daily limit must be between 1 and 100", 400);
    gapSec = Math.round(Number(body.gapMin ?? gapSec / 60) * 60);
    if (!(gapSec >= 30 && gapSec <= 3600)) return err("gap between emails must be between 1 and 60 minutes", 400);
    windowStart = body.windowStart || "00:00"; // optional window: empty means any time of day
    windowEnd = body.windowEnd || "23:59";
    if (!HHMM.test(windowStart) || !HHMM.test(windowEnd) || !(windowStart < windowEnd)) return err("sending window end must be after its start", 400);
    if (body.mode === "schedule") {
      startAt = new Date(String(body.startAt));
      if (Number.isNaN(startAt.getTime())) return err("pick a start date and time", 400);
      if (startAt.getTime() < now.getTime() - 60_000) return err("start time is in the past", 400);
      if (startAt.getTime() > now.getTime() + 60 * 86_400_000) return err("start time must be within 60 days", 400);
    }
    const { error: se } = await supabase.from("campaigns").update({ daily_limit: dailyLimit, window_start: windowStart, window_end: windowEnd, gap_seconds: gapSec }).eq("id", id);
    if (se) return err("could not save the sending settings", 500, { reason: classify(se) });
  }

  let skipped = 0;
  let held = 0;
  if (!resume) {
    const { data: pending } = await supabase.from("recipients").select("id,email,first_name,company,subject,body").eq("campaign_id", id).eq("status", "pending");
    const rows = pending ?? [];
    // Validate server-side, never trust stored issues. Emails that fail are held, not sent.
    const { data: tpl } = await supabase.from("campaigns").select("templates(rules)").eq("id", id).maybeSingle();
    const rules = (tpl as { templates?: { rules?: ValidateRules } | null } | null)?.templates?.rules;
    const checked = rows.map((r) => ({
      r,
      issues: !r.subject?.trim() || !r.body?.trim() ? ["email has no subject or body"] : validateEmail({ subject: r.subject, body: r.body, row: r, rules }).issues,
    }));
    const flagged = checked.filter((x) => x.issues.length);
    held = flagged.length;
    await Promise.all(flagged.map((f) => supabase.from("recipients").update({ issues: f.issues }).eq("id", f.r.id)));
    const { data: blocks } = await supabase.from("block_list").select("email").eq("user_id", user.id);
    const blocked = new Set((blocks ?? []).map((b) => b.email.toLowerCase()));
    const good = checked.filter((x) => !x.issues.length).map((x) => x.r);
    const skipIds = good.filter((r) => blocked.has(r.email.toLowerCase())).map((r) => r.id);
    const okIds = good.filter((r) => !blocked.has(r.email.toLowerCase())).map((r) => r.id);
    skipped = skipIds.length;
    for (const [status, list] of [["skipped", skipIds], ["approved", okIds]] as const) {
      for (const c of chunks(list, 100)) {
        const { error: e } = await supabase.from("recipients").update({ status }).in("id", c);
        if (e) { log.error("recipients.update_failed", { err: e, status, count: c.length }); return err("could not update recipients, try again", 500, { reason: classify(e) }); }
      }
    }
  }

  const { data: approved } = await supabase.from("recipients").select("id").eq("campaign_id", id).eq("status", "approved").order("id");
  const ids = (approved ?? []).map((r) => r.id);
  if (!ids.length) return err(held ? `nothing to send: ${held} email(s) need attention (see Tracking)` : "no emails to send", 400, { held });

  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  let times: Date[];
  try {
    times = computeSchedule({ count: ids.length, dailyLimit, windowStart, windowEnd, timezone: profile?.timezone ?? "Asia/Kolkata", now, rng: Math.random, gapSec, startAt });
  } catch (e) {
    log.warn("schedule.invalid", { err: e, timezone: profile?.timezone, window: [windowStart, windowEnd] });
    return err(e instanceof Error ? e.message : "invalid schedule settings", 400); // bad time zone or window
  }

  const admin = createAdminClient();
  let queued = 0;
  let failed = 0;
  let lastEnqueueErr: unknown;
  for (const c of chunks(ids.map((rid, i) => ({ rid, t: times[i] })), 20)) {
    await Promise.all(c.map(async ({ rid, t }) => {
      const { error: e1 } = await supabase.from("recipients").update({ send_after: t.toISOString(), status: "queued" }).eq("id", rid);
      const { error: e2 } = e1 ? { error: e1 } : await admin.rpc("enqueue_send", { p_recipient: rid, p_delay: Math.max(0, Math.round((t.getTime() - now.getTime()) / 1000)) });
      if (e2) {
        failed++;
        lastEnqueueErr = e2;
        log.error("enqueue.failed", { err: e2, recipientId: rid, step: e1 ? "mark_queued" : "enqueue_send" }); // e.g. function enqueue_send missing = migration not applied
        await supabase.from("recipients").update({ status: "approved" }).eq("id", rid); // stays resumable
      } else queued++;
    }));
  }
  if (queued) await supabase.from("campaigns").update({ status: "sending" }).eq("id", id);
  log.info("send.started", { queued, held, skipped, failed, gapSec, dailyLimit, scheduled: !!startAt });
  if (failed) return err(`${failed} email(s) could not be queued; press Resume to retry`, 500, { queued, held, skipped, reason: classify(lastEnqueueErr) });
  return NextResponse.json({ queued, held, skipped, firstSendAt: times[0].toISOString(), lastSendAt: times[times.length - 1].toISOString() });
});

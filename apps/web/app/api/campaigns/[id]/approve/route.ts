import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeSchedule } from "@/lib/scheduling";
import { validateEmail, type ValidateRules } from "@mailpilot/shared";

export const runtime = "nodejs";

const err = (error: string, status: number) => NextResponse.json({ error }, { status });
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return err("unauthorized", 401);
  const body = (await request.json().catch(() => ({}))) as { resume?: boolean };
  const resume = body.resume === true;

  const { data: campaign } = await supabase.from("campaigns").select("id,status,daily_limit,window_start,window_end").eq("id", id).maybeSingle();
  if (!campaign) return err("campaign not found", 404);
  if (campaign.status === "done") return err("campaign is already done", 400);
  const { data: conn } = await supabase.from("gmail_connections").select("status").eq("user_id", user.id).maybeSingle();
  if (!conn || conn.status !== "ok") return err("connect Gmail (status ok) before sending", 400);

  let skipped = 0;
  if (!resume) {
    const { data: pending } = await supabase.from("recipients").select("id,email,first_name,company,subject,body").eq("campaign_id", id).eq("status", "pending");
    const rows = pending ?? [];
    const bad = rows.filter((r) => !r.subject?.trim() || !r.body?.trim()).length;
    if (bad) return err(`${bad} pending recipient(s) have no subject or body. Personalise them first.`, 400);
    // Re-validate server-side: hand edits clear the stored issues, so never trust them. Flagged emails are not sent.
    const { data: tpl } = await supabase.from("campaigns").select("templates(rules)").eq("id", id).maybeSingle();
    const rules = (tpl as { templates?: { rules?: ValidateRules } | null } | null)?.templates?.rules;
    const flagged = rows.map((r) => ({ id: r.id, issues: validateEmail({ subject: r.subject!, body: r.body!, row: r, rules }).issues })).filter((x) => x.issues.length);
    if (flagged.length) {
      await Promise.all(flagged.map((f) => supabase.from("recipients").update({ issues: f.issues }).eq("id", f.id)));
      return err(`${flagged.length} email(s) have issues (see the Preview tab). Edit or delete them, then approve again.`, 400);
    }
    const { data: blocks } = await supabase.from("block_list").select("email").eq("user_id", user.id);
    const blocked = new Set((blocks ?? []).map((b) => b.email.toLowerCase()));
    const skipIds = rows.filter((r) => blocked.has(r.email.toLowerCase())).map((r) => r.id);
    const okIds = rows.filter((r) => !blocked.has(r.email.toLowerCase())).map((r) => r.id);
    skipped = skipIds.length;
    for (const c of chunks(skipIds, 100)) await supabase.from("recipients").update({ status: "skipped" }).in("id", c);
    for (const c of chunks(okIds, 100)) await supabase.from("recipients").update({ status: "approved" }).in("id", c);
  }

  const { data: approved } = await supabase.from("recipients").select("id").eq("campaign_id", id).eq("status", "approved").order("id");
  const ids = (approved ?? []).map((r) => r.id);
  if (!ids.length) return err("no approved recipients to schedule", 400);

  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  const now = new Date();
  let times: Date[];
  try {
    times = computeSchedule({
      count: ids.length, dailyLimit: campaign.daily_limit ?? 30,
      windowStart: String(campaign.window_start ?? "10:00").slice(0, 5), windowEnd: String(campaign.window_end ?? "18:00").slice(0, 5),
      timezone: profile?.timezone ?? "Asia/Kolkata", now, rng: Math.random,
    });
  } catch (e) {
    return err(e instanceof Error ? e.message : "invalid schedule settings", 400); // bad time zone or window
  }

  const admin = createAdminClient();
  let queued = 0;
  let failed = 0;
  for (const c of chunks(ids.map((rid, i) => ({ rid, t: times[i] })), 20)) {
    await Promise.all(c.map(async ({ rid, t }) => {
      const { error: e1 } = await supabase.from("recipients").update({ send_after: t.toISOString(), status: "queued" }).eq("id", rid);
      const { error: e2 } = e1 ? { error: e1 } : await admin.rpc("enqueue_send", { p_recipient: rid, p_delay: Math.max(0, Math.round((t.getTime() - now.getTime()) / 1000)) });
      if (e2) {
        failed++;
        await supabase.from("recipients").update({ status: "approved" }).eq("id", rid); // stays resumable
      } else queued++;
    }));
  }
  if (queued) await supabase.from("campaigns").update({ status: "sending" }).eq("id", id);
  if (failed) return NextResponse.json({ error: `${failed} recipient(s) could not be queued; press Resume to retry`, queued, skipped }, { status: 500 });
  return NextResponse.json({ queued, skipped, firstSendAt: times[0].toISOString(), lastSendAt: times[times.length - 1].toISOString() });
}

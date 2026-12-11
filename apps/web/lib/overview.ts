import type { SupabaseClient } from "@supabase/supabase-js";
import { localDayStartUtc } from "./scheduling";

// Read helpers for the Today page, the campaigns list and the header. Row Level Security already scopes every query to the signed-in user.

export type RecipientLite = { campaign_id: string; status: string; variant: "A" | "B" | null; send_after: string | null };
export type CampaignLite = { id: string; name: string; status: string; created_at: string | null; daily_limit: number | null };
export type Rate = { sent: number; replied: number; pct: number | null };
export type CampaignState = "draft" | "sending" | "scheduled" | "paused" | "done";
export type CampaignSummary = {
  id: string; name: string; createdAt: string | null; state: CampaignState; startsAt: string | null;
  total: number; sent: number; replied: number; failed: number; pct: number | null; a: Rate; b: Rate;
};

const SENT_LIKE = new Set(["sent", "replied", "bounced"]);

export const ratePct = (replied: number, sent: number) => (sent ? Math.round((replied / sent) * 1000) / 10 : null);
const rate = (rows: RecipientLite[]): Rate => {
  const sent = rows.filter((r) => SENT_LIKE.has(r.status)).length;
  const replied = rows.filter((r) => r.status === "replied").length;
  return { sent, replied, pct: ratePct(replied, sent) };
};

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&apos;": "'" };

/** Gmail's snippet is HTML-escaped and runs on into the quoted original ("On <date> <who> wrote: ..."). Show only the reply itself. */
export function cleanSnippet(s: string | null): string | null {
  if (!s) return null;
  const text = s.replace(/&(?:lt|gt|amp|quot|apos);|&#(\d+);/g, (m, d) => (d ? String.fromCodePoint(Number(d)) : ENTITIES[m])).replace(/\s+/g, " ").trim();
  return text.replace(/\s*On .{3,100}? wrote:.*$/i, "").trim() || text || null;
}

export const initials =(name: string | null | undefined, email: string) =>
  (name?.trim() ? name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") : email.slice(0, 2)).toUpperCase();

export function summarizeCampaign(c: CampaignLite, rows: RecipientLite[], now: Date): CampaignSummary {
  const sent = rows.filter((r) => SENT_LIKE.has(r.status)).length;
  const replied = rows.filter((r) => r.status === "replied").length;
  const failed = rows.filter((r) => r.status === "failed" || r.status === "bounced").length;
  const queued = rows.filter((r) => r.status === "queued" || r.status === "approved").map((r) => r.send_after).filter((s): s is string => !!s).sort();
  const startsAt = queued[0] ?? null;
  let state: CampaignState = "draft";
  if (c.status === "paused") state = "paused";
  else if (c.status === "done") state = "done";
  else if (c.status === "sending") state = sent === 0 && startsAt && new Date(startsAt) > now ? "scheduled" : "sending";
  return {
    id: c.id, name: c.name, createdAt: c.created_at, state, startsAt: state === "scheduled" ? startsAt : null,
    total: rows.length, sent, replied, failed, pct: ratePct(replied, sent),
    a: rate(rows.filter((r) => r.variant === "A")), b: rate(rows.filter((r) => r.variant === "B")),
  };
}

// shortcut: pulls every recipient's status for the user's campaigns and counts in JS; move to a SQL view past ~5k recipients.
export async function getCampaignSummaries(db: SupabaseClient, now = new Date()): Promise<CampaignSummary[]> {
  const [c, r] = await Promise.all([
    db.from("campaigns").select("id,name,status,created_at,daily_limit").order("created_at", { ascending: false }),
    db.from("recipients").select("campaign_id,status,variant,send_after"),
  ]);
  if (c.error) throw new Error(c.error.message);
  const byCampaign = new Map<string, RecipientLite[]>();
  for (const row of (r.data ?? []) as RecipientLite[]) byCampaign.set(row.campaign_id, [...(byCampaign.get(row.campaign_id) ?? []), row]);
  return ((c.data ?? []) as CampaignLite[]).map((x) => summarizeCampaign(x, byCampaign.get(x.id) ?? [], now));
}

export async function timezoneOf(db: SupabaseClient, userId: string) {
  const { data } = await db.from("profiles").select("timezone,full_name").eq("id", userId).maybeSingle();
  return { tz: (data?.timezone as string | null) ?? "Asia/Kolkata", name: (data?.full_name as string | null) ?? null };
}

/** Header data: who is signed in, and today's sends against the limit of the campaign that is sending. */
export async function getShell(db: SupabaseClient, user: { id: string; email?: string | null }, now = new Date()) {
  const { tz, name } = await timezoneOf(db, user.id);
  const dayStart = localDayStartUtc(now, tz).toISOString();
  const [sent, active] = await Promise.all([
    db.from("send_log").select("sent_at", { count: "exact", head: true }).gte("sent_at", dayStart),
    db.from("campaigns").select("daily_limit").eq("status", "sending"),
  ]);
  const limits = (active.data ?? []).map((x) => x.daily_limit as number | null).filter((n): n is number => !!n);
  return { initials: initials(name, user.email ?? "??"), email: user.email ?? "", sentToday: sent.count ?? 0, dailyLimit: limits.length ? Math.max(...limits) : null, tz };
}

export type TodaySend = { at: string; replied: boolean; name: string | null };
export type TodayReply = { at: string; name: string | null; company: string | null; email: string | null; snippet: string | null; variant: "A" | "B" | null; campaignId: string | null };

export async function getToday(db: SupabaseClient, user: { id: string }, now = new Date()) {
  const { tz } = await timezoneOf(db, user.id);
  const dayStart = localDayStartUtc(now, tz);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000); // a DST day is 23/25h; the timeline just ends an hour early or late
  // Paused or finished campaigns can still hold queued rows; only a campaign that is sending counts toward "next send".
  const sendingRes = await db.from("campaigns").select("id,name,gap_seconds").eq("status", "sending");
  const sendingIds = (sendingRes.data ?? []).map((c) => c.id as string);
  const [sends, repliedToday, replies, queued, conn] = await Promise.all([
    db.from("send_log").select("sent_at, recipients(first_name,status)").gte("sent_at", dayStart.toISOString()).order("sent_at"),
    db.from("messages").select("id", { count: "exact", head: true }).eq("direction", "in").gte("created_at", dayStart.toISOString()),
    db.from("messages").select("created_at,snippet, recipients(first_name,company,email,variant,campaign_id)").eq("direction", "in").order("created_at", { ascending: false }).limit(3),
    sendingIds.length
      ? db.from("recipients").select("send_after").eq("status", "queued").in("campaign_id", sendingIds).not("send_after", "is", null).order("send_after").limit(80)
      : Promise.resolve({ data: [] as { send_after: string }[] }),
    db.from("gmail_connections").select("scopes").maybeSingle(),
  ]);
  type Rel<T> = T | T[] | null; // supabase-js types a to-one embed loosely
  const one = <T,>(x: Rel<T>) => (Array.isArray(x) ? x[0] ?? null : x);
  const times = (queued.data ?? []).map((q) => q.send_after as string);
  return {
    tz, dayStart: dayStart.toISOString(), dayEnd: dayEnd.toISOString(),
    sends: (sends.data ?? []).map((s) => { const r = one(s.recipients as Rel<{ first_name: string | null; status: string }>); return { at: s.sent_at as string, replied: r?.status === "replied", name: r?.first_name ?? null } as TodaySend; }),
    upcoming: times.filter((t) => t <= dayEnd.toISOString()),
    nextAt: times[0] ?? null,
    repliedToday: repliedToday.count ?? 0,
    replies: (replies.data ?? []).map((m) => { const r = one(m.recipients as Rel<{ first_name: string | null; company: string | null; email: string | null; variant: "A" | "B" | null; campaign_id: string | null }>); return { at: m.created_at as string, name: r?.first_name ?? null, company: r?.company ?? null, email: r?.email ?? null, snippet: cleanSnippet(m.snippet as string | null), variant: r?.variant ?? null, campaignId: r?.campaign_id ?? null } as TodayReply; }),
    connected: !!conn.data,
    canRead: !!(conn.data?.scopes as string[] | undefined)?.includes("https://www.googleapis.com/auth/gmail.readonly"),
    sendingName: (sendingRes.data?.[0]?.name as string | undefined) ?? null,
    gapSeconds: (sendingRes.data?.[0]?.gap_seconds as number | undefined) ?? null,
  };
}

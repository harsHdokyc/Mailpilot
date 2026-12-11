import { queryOptions } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

// One place for query keys + fetchers. Keys are nested under the campaign so a mutation can invalidate exactly what it touched.
export const qk = {
  recipients: (id: string) => ["campaign", id, "recipients"] as const,
  tracking: (id: string) => ["campaign", id, "tracking"] as const,
  stats: (id: string) => ["campaign", id, "stats"] as const,
  chat: (id: string) => ["campaign", id, "chat"] as const,
  sendReady: (id: string) => ["campaign", id, "send-ready"] as const,
  status: (id: string) => ["campaign", id, "status"] as const,
  held: (id: string) => ["campaign", id, "held"] as const,
  gmailOk: ["gmail", "send-ok"] as const,
  blockList: ["block-list"] as const,
  timezone: ["profile", "timezone"] as const,
};

export type RecipientRow = { id: string; email: string; first_name: string | null; company: string | null; status: string; attempts: number | null };
export type TrackingMsg = { direction: string; created_at: string };
export type TrackingRow = { id: string; email: string; first_name: string | null; company: string | null; variant: "A" | "B" | null; subject: string | null; body: string | null; status: string; issues: string[] | null; send_after: string | null; messages: TrackingMsg[] };
export type StatsRow = { variant: "A" | "B" | null; sent: number; replied: number; bounced: number };
export type ChatMsg = { role: "user" | "assistant"; content: string };

const db = () => createClient();
const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export const recipientsOptions = (id: string) =>
  queryOptions({
    queryKey: qk.recipients(id),
    queryFn: async () => must(await db().from("recipients").select("id,email,first_name,company,status,attempts").eq("campaign_id", id).order("email")) as RecipientRow[],
  });

export const blockListOptions = () =>
  queryOptions({
    queryKey: qk.blockList,
    queryFn: async () => must(await db().from("block_list").select("email")).map((b) => b.email.toLowerCase()),
    staleTime: 60_000,
  });

// Replies are checked every minute server-side, so 15s polling is enough. Polling pauses while the tab is hidden.
export const trackingOptions = (id: string) =>
  queryOptions({
    queryKey: qk.tracking(id),
    queryFn: async () =>
      must(await db().from("recipients").select("id,email,first_name,company,variant,subject,body,status,issues,send_after,messages(direction,created_at)").eq("campaign_id", id).order("email")) as unknown as TrackingRow[],
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

export const statsOptions = (id: string) =>
  queryOptions({
    queryKey: qk.stats(id),
    queryFn: async () => {
      const [stats, conn] = await Promise.all([
        db().from("campaign_stats").select("variant, sent, replied, bounced").eq("campaign_id", id),
        db().from("gmail_connections").select("scopes").maybeSingle(),
      ]);
      return {
        rows: must(stats) as StatsRow[],
        canRead: !!conn.data?.scopes?.includes("https://www.googleapis.com/auth/gmail.readonly"),
      };
    },
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

// Messages are persisted server-side; the cache is the live copy while chatting, so never refetch on its own.
export const chatOptions = (id: string) =>
  queryOptions({
    queryKey: qk.chat(id),
    queryFn: async () => must(await db().from("chat_messages").select("role, content").eq("campaign_id", id).order("created_at")) as ChatMsg[],
    staleTime: Infinity,
  });

export const sendReadyOptions = (id: string) =>
  queryOptions({
    queryKey: qk.sendReady(id),
    queryFn: async () => {
      const { count, error } = await db().from("recipients").select("id", { count: "exact", head: true }).eq("campaign_id", id).eq("status", "pending").not("subject", "is", null);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

export const statusOptions = (id: string) =>
  queryOptions({
    queryKey: qk.status(id),
    queryFn: async () => (must(await db().from("campaigns").select("status").eq("id", id).maybeSingle()) as { status: string } | null)?.status ?? "",
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

export const timezoneOptions = () =>
  queryOptions({
    queryKey: qk.timezone,
    queryFn: async () => {
      const { data: { user } } = await db().auth.getUser();
      if (!user) return "Asia/Kolkata";
      const p = must(await db().from("profiles").select("timezone").eq("id", user.id).maybeSingle()) as { timezone: string | null } | null;
      return p?.timezone ?? "Asia/Kolkata";
    },
    staleTime: Infinity,
  });

// Pending emails that currently carry quality issues. The approve route re-validates, so this is "currently held", not final.
export const heldOptions = (id: string) =>
  queryOptions({
    queryKey: qk.held(id),
    queryFn: async () => {
      const { data, error } = await db().from("recipients").select("issues").eq("campaign_id", id).eq("status", "pending");
      if (error) throw new Error(error.message);
      return (data ?? []).filter((r: { issues: string[] | null }) => !!r.issues?.length).length;
    },
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

// Same condition the approve route enforces: a Gmail connection with status ok.
export const gmailOkOptions = () =>
  queryOptions({
    queryKey: qk.gmailOk,
    queryFn: async () => {
      const { data, error } = await db().from("gmail_connections").select("status").maybeSingle();
      if (error) throw new Error(error.message);
      return data?.status === "ok";
    },
    staleTime: 30_000,
  });

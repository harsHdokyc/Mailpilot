import { queryOptions } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { getCampaignSummaries, getShell, getToday, timezoneOf } from "@/lib/overview";

// Client-side data for the signed-in pages. Everything here is cached by TanStack Query, so revisiting a page shows the last data
// instantly and refreshes it in the background (stale-while-revalidate). Row Level Security scopes every read to the signed-in user.
const db = () => createClient();

// getSession() reads the stored session locally (no network round trip), unlike getUser().
async function me() {
  const { data: { session } } = await db().auth.getSession();
  if (!session) throw new Error("Not signed in");
  return session.user;
}

export const pk = {
  shell: ["shell"] as const,
  recent: ["recent-campaigns"] as const,
  today: ["today"] as const,
  campaigns: ["campaigns"] as const,
  settings: ["settings"] as const,
  head: (id: string) => ["campaign", id, "head"] as const,
};

export const shellOptions = () =>
  queryOptions({ queryKey: pk.shell, queryFn: async () => getShell(db(), await me()), staleTime: 20_000, refetchInterval: 60_000, refetchIntervalInBackground: false });

export const recentOptions = () =>
  queryOptions({
    queryKey: pk.recent,
    queryFn: async () => {
      const { data, error } = await db().from("campaigns").select("id,name").order("created_at", { ascending: false }).limit(8);
      if (error) throw new Error(error.message);
      return (data ?? []) as { id: string; name: string }[];
    },
    staleTime: 60_000,
  });

export const todayOptions = () =>
  queryOptions({ queryKey: pk.today, queryFn: async () => getToday(db(), await me()), staleTime: 10_000, refetchInterval: 30_000, refetchIntervalInBackground: false });

export const campaignsOptions = () =>
  queryOptions({
    queryKey: pk.campaigns,
    queryFn: async () => {
      const user = await me();
      const [rows, { tz }] = await Promise.all([getCampaignSummaries(db()), timezoneOf(db(), user.id)]);
      return { rows, tz };
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

export type SettingsData = {
  conn: { gmail_address: string | null; scopes: string[] | null; status: string | null; connected_at: string | null } | null;
  tz: string; name: string | null; email: string;
};
export const settingsOptions = () =>
  queryOptions({
    queryKey: pk.settings,
    queryFn: async (): Promise<SettingsData> => {
      const user = await me();
      const [conn, { tz, name }] = await Promise.all([
        db().from("gmail_connections").select("gmail_address, scopes, status, connected_at").maybeSingle(),
        timezoneOf(db(), user.id),
      ]);
      if (conn.error) throw new Error(conn.error.message);
      return { conn: conn.data as SettingsData["conn"], tz, name, email: user.email ?? "" };
    },
    staleTime: 30_000,
  });

// Header of a campaign page: name, status and the facts behind the journey strip's "done" marks.
export type CampaignHead = { id: string; name: string; status: string; recipients: number; written: number } | null;
export const campaignHeadOptions = (id: string) =>
  queryOptions({
    queryKey: pk.head(id),
    queryFn: async (): Promise<CampaignHead> => {
      const [c, r, w] = await Promise.all([
        db().from("campaigns").select("id,name,status").eq("id", id).maybeSingle(),
        db().from("recipients").select("id", { count: "exact", head: true }).eq("campaign_id", id),
        db().from("recipients").select("id", { count: "exact", head: true }).eq("campaign_id", id).not("subject", "is", null),
      ]);
      if (c.error) throw new Error(c.error.message);
      return c.data ? { ...(c.data as { id: string; name: string; status: string }), recipients: r.count ?? 0, written: w.count ?? 0 } : null;
    },
    staleTime: 5_000,
    refetchInterval: 8_000,
    refetchIntervalInBackground: false,
  });

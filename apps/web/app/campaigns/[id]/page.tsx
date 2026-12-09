import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { RecipientsTab } from "./tabs/recipients-tab";
import { ChatTab } from "./tabs/chat-tab";
import { PreviewTab } from "./tabs/preview-tab";
import { SendTab } from "./tabs/send-tab";
import { StatsTab } from "./tabs/stats-tab";

export const dynamic = "force-dynamic";

const TABS = {
  recipients: RecipientsTab,
  chat: ChatTab,
  preview: PreviewTab,
  send: SendTab,
  stats: StatsTab,
} as const;
type Tab = keyof typeof TABS;

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab: rawTab } = await searchParams;
  const tab: Tab = rawTab && rawTab in TABS ? (rawTab as Tab) : "recipients";

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: campaign } = await supabase.from("campaigns").select("id,name,status").eq("id", id).maybeSingle();
  if (!campaign) notFound();

  const Active = TABS[tab];
  return (
    <main style={{ maxWidth: 840, margin: "40px auto" }}>
      <p><Link href="/campaigns">&larr; Campaigns</Link></p>
      <h1 style={{ marginBottom: 4 }}>{campaign.name}</h1>
      <p style={{ marginTop: 0, color: "#666" }}>Status: {campaign.status}</p>
      <nav style={{ display: "flex", gap: 16, borderBottom: "1px solid #ddd", margin: "16px 0" }}>
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link
            key={t}
            href={`/campaigns/${id}?tab=${t}`}
            style={{ padding: "6px 0", textTransform: "capitalize", fontWeight: t === tab ? 700 : 400, borderBottom: t === tab ? "2px solid #000" : "none" }}
          >
            {t}
          </Link>
        ))}
      </nav>
      <Active campaignId={id} />
    </main>
  );
}

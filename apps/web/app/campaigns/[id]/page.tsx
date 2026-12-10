import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { TabLoader, type Tab } from "./tabs/tab-loader";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const TAB_NAMES: Tab[] = ["recipients", "chat", "send", "tracking"];

// Flow: add recipients -> describe the offer in chat (emails are written) -> send (now or scheduled) -> track.
export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab: rawTab } = await searchParams;
  const tab: Tab = TAB_NAMES.find((t) => t === rawTab) ?? "recipients";

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: campaign } = await supabase.from("campaigns").select("id,name,status").eq("id", id).maybeSingle();
  if (!campaign) notFound();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/campaigns" className="text-sm text-muted-foreground hover:underline">&larr; Campaigns</Link>
      <h1 className="mt-2 text-2xl font-semibold">{campaign.name}</h1>
      <p className="text-sm text-muted-foreground">Status: {campaign.status}</p>
      <nav className="my-4 flex gap-5 border-b">
        {TAB_NAMES.map((t) => (
          <Link
            key={t}
            href={`/campaigns/${id}?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className={cn("-mb-px border-b-2 py-1.5 text-sm capitalize", t === tab ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t}
          </Link>
        ))}
      </nav>
      <TabLoader tab={tab} campaignId={id} />
    </main>
  );
}

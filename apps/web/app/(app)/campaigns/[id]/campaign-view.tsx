"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { notFound, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { campaignHeadOptions, pk } from "@/lib/page-queries";
import { MarginLabel } from "@/components/shell/margin-label";
import { Journey } from "@/components/campaigns/journey";
import { DeleteCampaign } from "@/components/campaigns/delete-campaign";
import { Skeleton } from "@/components/ui/skeleton";
import { TabLoader, type Tab } from "./tabs/tab-loader";

const TAB_NAMES: Tab[] = ["recipients", "chat", "send", "tracking"];
const tabOf = (raw: string | null): Tab => TAB_NAMES.find((t) => t === raw) ?? "recipients";

// Flow: add recipients -> describe the offer in chat (emails are written) -> send (now or scheduled) -> track.
// The header and the journey strip come from the TanStack cache; switching tabs swaps only the area below them, with no server trip.
export function CampaignView({ id }: { id: string }) {
  const params = useSearchParams();
  const qc = useQueryClient();
  const router = useRouter();
  const [gone, setGone] = useState(false); // set right after a delete so the page does not flash "not found" while we navigate away
  const [tab, setTab] = useState<Tab>(tabOf(params.get("tab")));
  useEffect(() => setTab(tabOf(params.get("tab"))), [params]); // browser back/forward

  const head = useQuery(campaignHeadOptions(id));

  // Whenever one of this campaign's tab queries refreshes (recipients saved, emails written, sent, polled...), the header facts may have
  // changed too (journey ticks, status), so refresh them once things settle.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = qc.getQueryCache().subscribe((e) => {
      const key = e.query.queryKey;
      if (e.type === "updated" && e.action.type === "success" && key[0] === "campaign" && key[1] === id && key[2] !== "head") {
        clearTimeout(timer);
        timer = setTimeout(() => void qc.invalidateQueries({ queryKey: pk.head(id), exact: true }), 400);
      }
    });
    return () => { off(); clearTimeout(timer); };
  }, [qc, id]);

  const select = (t: Tab) => {
    setTab(t);
    window.history.pushState(null, "", `/campaigns/${id}?tab=${t}`);
  };

  if (gone) return null;
  if (head.isPending) {
    return (
      <>
        <MarginLabel>02 — Campaign</MarginLabel>
        <Skeleton className="h-3 w-56" />
        <Skeleton className="mt-4 h-14 w-full max-w-xl" />
        <Skeleton className="my-9 h-8 w-full max-w-3xl" />
      </>
    );
  }
  if (head.error) return <p role="alert" className="text-sm text-destructive">Could not load this campaign: {head.error.message}</p>;
  const c = head.data;
  if (!c) notFound();

  return (
    <>
      <MarginLabel>{`02 — Campaign · ${c.status}`}</MarginLabel>
      <div className="flex items-start justify-between gap-6">
        <div className="eyebrow flex flex-wrap gap-x-2.5 gap-y-1">
          <Link href="/campaigns" className="hover:text-foreground">Campaigns</Link><span aria-hidden>/</span><span className="text-foreground">{c.name}</span>
        </div>
        <DeleteCampaign id={id} name={c.name} recipients={c.recipients} sending={c.status === "sending"} onDeleted={() => { setGone(true); router.push("/campaigns"); }} className="shrink-0" />
      </div>
      <h1 className="mt-3.5 font-serif text-[clamp(34px,5vw,60px)] font-normal leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere]">{c.name}</h1>
      <Journey
        campaignId={id}
        current={tab}
        recipients={c.recipients}
        onSelect={select}
        done={{ recipients: c.recipients > 0, chat: c.written > 0, send: ["sending", "paused", "done"].includes(c.status) }}
      />
      <TabLoader tab={tab} campaignId={id} />
    </>
  );
}

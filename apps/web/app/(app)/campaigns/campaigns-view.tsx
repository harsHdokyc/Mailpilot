"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { campaignsOptions } from "@/lib/page-queries";
import type { CampaignState } from "@/lib/overview";
import { MarginLabel } from "@/components/shell/margin-label";
import { CampaignLedger } from "@/components/campaigns/campaign-ledger";
import { NewCampaignForm } from "@/components/campaigns/new-campaign-form";
import { cn } from "@/lib/utils";
import { ListSkeleton } from "./loading";

const TABS: { key: string; label: string; match?: CampaignState }[] = [
  { key: "all", label: "All" },
  { key: "sending", label: "Sending", match: "sending" },
  { key: "scheduled", label: "Scheduled", match: "scheduled" },
  { key: "paused", label: "Paused", match: "paused" },
  { key: "drafts", label: "Drafts", match: "draft" },
  { key: "done", label: "Done", match: "done" },
];

// The heading and the "start a new one" line render at once; only the list waits for (cached) data.
export function CampaignsView({ createAction }: { createAction: (formData: FormData) => void | Promise<void> }) {
  const params = useSearchParams();
  const [state, setState] = useState(params.get("state") ?? "all");
  const q = useQuery(campaignsOptions());
  const tab = TABS.find((t) => t.key === state) ?? TABS[0];
  const rows = q.data?.rows ?? [];
  const count = (t: (typeof TABS)[number]) => (t.match ? rows.filter((r) => r.state === t.match).length : rows.length);
  const shown = tab.match ? rows.filter((r) => r.state === tab.match) : rows;

  // Switch the filter in place (no server round trip) and keep the URL shareable.
  const pick = (key: string) => {
    setState(key);
    window.history.replaceState(null, "", key === "all" ? "/campaigns" : `/campaigns?state=${key}`);
  };

  return (
    <>
      <MarginLabel>{q.data ? `02 — Campaigns · ${rows.length} total` : "02 — Campaigns"}</MarginLabel>
      <h1 className="max-w-[1080px] font-serif text-[clamp(44px,6vw,80px)] leading-none tracking-[-0.03em]">
        Every campaign, <em className="text-signal">one line</em> each.
      </h1>
      <NewCampaignForm action={createAction} />

      {q.error && !q.data ? (
        <p role="alert" className="text-sm text-destructive">Could not load campaigns: {q.error.message}</p>
      ) : !q.data ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <div className="border-t border-foreground py-14 font-serif text-3xl text-ink3">
          No campaigns yet. <Link href="/campaigns#new" className="text-signal underline underline-offset-4">Type a name above and press Enter.</Link>
        </div>
      ) : (
        <>
          <nav aria-label="Filter campaigns" className="mb-4 flex flex-wrap gap-x-5 gap-y-2 font-medium">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => pick(t.key)}
                aria-current={t.key === tab.key ? "page" : undefined}
                className={cn("border-b-2 pb-1", t.key === tab.key ? "border-signal text-foreground" : "border-transparent text-ink3 hover:text-foreground")}
              >
                {t.label} · {count(t)}
              </button>
            ))}
          </nav>
          {shown.length ? <CampaignLedger rows={shown} tz={q.data.tz} size="lg" deletable /> : <div className="border-t border-foreground py-10 font-serif text-2xl text-ink3">Nothing in {tab.label.toLowerCase()} right now.</div>}
        </>
      )}
    </>
  );
}

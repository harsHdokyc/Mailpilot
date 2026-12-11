"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { campaignsOptions, todayOptions } from "@/lib/page-queries";
import { MarginLabel } from "@/components/shell/margin-label";
import { CampaignLedger } from "@/components/campaigns/campaign-ledger";
import { Countdown, Roll } from "@/components/today/hero";
import { Runway } from "@/components/today/runway";
import Loading from "./loading";

const btn = "inline-flex items-center gap-2.5 rounded-full bg-foreground px-[18px] py-2.5 text-sm font-medium text-background";

// Today: data comes from the TanStack cache, so coming back to this page shows it instantly and refreshes in the background.
export function TodayView() {
  const t = useQuery(todayOptions());
  const c = useQuery(campaignsOptions());
  const failure = t.error ?? c.error;
  if (failure && !t.data) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Could not load Today: {failure.message}{" "}
        <button type="button" className="underline underline-offset-4" onClick={() => { void t.refetch(); void c.refetch(); }}>Try again</button>
      </p>
    );
  }
  if (!t.data || !c.data) return <Loading />;
  const today = t.data;
  const campaigns = c.data.rows;

  const clock = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: today.tz }).format(new Date(iso));
  const dateLabel = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: today.tz }).format(new Date());
  const sent = today.sends.length;
  const idle = !sent && !today.nextAt;

  return (
    <>
      <MarginLabel>{`01 — Today · ${dateLabel}`}</MarginLabel>
      <h1 className="max-w-[1080px] font-serif text-[clamp(44px,6vw,80px)] leading-none tracking-[-0.03em]">
        {!today.connected ? (
          <>Connect Gmail to <em className="text-signal">start sending.</em></>
        ) : idle ? (
          <>Quiet so far. Start a <em className="text-signal">campaign.</em></>
        ) : (
          <>
            <Roll value={sent} /> sent today.<br />
            {today.canRead && <><em className="text-signal"><Roll value={today.repliedToday} /> replied.</em>{" "}</>}
            {today.nextAt ? <>The next one leaves in <Countdown to={today.nextAt} /></> : "Nothing else is queued."}
          </>
        )}
      </h1>
      <div className="eyebrow mb-14 mt-6 flex flex-wrap gap-x-7 gap-y-2">
        {today.sendingName && <span><i className="glyph glyph-live" />Sending · {today.sendingName}</span>}
        {today.gapSeconds && <span>Gap {Math.round(today.gapSeconds / 60)} min ±30%</span>}
        <span>{today.connected ? "Gmail connected" : "Gmail not connected"}</span>
        <span>{today.tz}</span>
        {!today.connected && <Link href="/settings" className="text-signal underline underline-offset-4">Connect in Settings</Link>}
      </div>

      <div className="mb-16 grid gap-14 lg:grid-cols-[1fr_360px]">
        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-[34px] leading-[1.1] tracking-tight">Today&apos;s runway</h2>
            <span className="eyebrow flex items-center gap-3 max-sm:hidden">sent <i className="glyph glyph-sent !mr-0" /> replied <i className="glyph glyph-replied !mr-0" /> queued <i className="glyph glyph-sched !mr-0" /></span>
          </div>
          <Runway sends={today.sends} upcoming={today.upcoming} dayStart={today.dayStart} nextAt={today.nextAt} tz={today.tz} />
        </section>

        <section>
          <h2 className="mb-5 font-serif text-[34px] leading-[1.1] tracking-tight">Replies, latest</h2>
          {!today.canRead && today.connected ? (
            <div className="sheet-paper p-6 text-sm text-ink2">Connect read access to track replies. <Link href="/settings" className="text-signal underline underline-offset-4">Open Settings</Link></div>
          ) : today.replies.length === 0 ? (
            <div className="sheet-paper p-6 font-serif text-2xl text-ink3">No replies yet. They show up here within a minute of arriving.</div>
          ) : (
            <div>
              {today.replies.map((r, i) => (
                <Link key={r.at + i} href={r.campaignId ? `/campaigns/${r.campaignId}?tab=tracking` : "/campaigns"} className={`sheet-paper -mb-2.5 block p-6 transition-transform hover:-translate-y-0.5 ${["-rotate-[0.6deg]", "rotate-[0.5deg]", "-rotate-[0.3deg]"][i] ?? ""}`}>
                  <span className="eyebrow">{[r.name ?? r.email, r.company, clock(r.at)].filter(Boolean).join(" · ")}</span>
                  <q className="my-3 block font-serif text-[22px] italic leading-[1.25]">{r.snippet ?? "(no preview)"}</q>
                  {r.variant && <span className="eyebrow !text-moss">● variant {r.variant}</span>}
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-serif text-[34px] leading-[1.1] tracking-tight">Campaigns</h2>
        <Link href="/campaigns#new" className={btn}>New campaign <span className="text-signal">→</span></Link>
      </div>
      {campaigns.length ? (
        <>
          <CampaignLedger rows={campaigns.slice(0, 5)} tz={today.tz} size="sm" />
          {campaigns.length > 5 && <Link href="/campaigns" className="mt-5 inline-block text-sm text-ink2 underline underline-offset-4 hover:text-foreground">All {campaigns.length} campaigns →</Link>}
        </>
      ) : (
        <div className="border-t border-foreground py-14 font-serif text-3xl text-ink3">No campaigns yet. <Link href="/campaigns#new" className="text-signal underline underline-offset-4">Start your first one.</Link></div>
      )}
    </>
  );
}

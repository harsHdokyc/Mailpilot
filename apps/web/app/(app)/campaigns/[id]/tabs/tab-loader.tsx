"use client";
import dynamic from "next/dynamic";

// Each tab is its own chunk, fetched only when that tab is open. ssr:false is allowed here because this is a Client Component;
// the skeleton is what the server renders and what shows while the chunk loads. Calm ink lines, no spinners.
const Line = ({ className = "" }: { className?: string }) => <div aria-hidden className={`animate-pulse rounded-sm bg-nude ${className}`} />;
const Rows = ({ n }: { n: number }) => (
  <div className="border-t border-foreground">{Array.from({ length: n }, (_, i) => <div key={i} className="flex h-14 items-center gap-4 border-b border-border"><Line className="h-3 w-1/3" /><Line className="h-3 w-1/5 max-sm:hidden" /></div>)}</div>
);
const Busy = ({ children }: { children: React.ReactNode }) => <div role="status" aria-busy="true" aria-label="Loading">{children}</div>;

const RecipientsTab = dynamic(() => import("./recipients-tab").then((m) => m.RecipientsTab), {
  ssr: false,
  loading: () => (
    <Busy>
      <Line className="h-8 w-56" /><Line className="mt-4 h-3 w-2/3" /><div className="sheet-paper mt-5 p-6"><Line className="h-32 w-full" /></div>
      <Line className="mb-5 mt-14 h-8 w-64" /><Rows n={3} />
    </Busy>
  ),
});
const ChatTab = dynamic(() => import("./chat-tab").then((m) => m.ChatTab), {
  ssr: false,
  loading: () => (
    <Busy>
      <div className="grid gap-14 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <Line className="h-7 w-3/4" /><div className="border-l-2 border-nude pl-5"><Line className="h-3 w-2/3" /><Line className="mt-3 h-3 w-1/2" /></div>
          <div className="sheet-paper p-5"><Line className="h-14 w-full" /></div>
        </div>
        <div className="space-y-5 max-lg:hidden"><Line className="h-8 w-48" /><Line className="h-3 w-24" /><Line className="h-4 w-40" /><Line className="h-3 w-24" /><Line className="h-4 w-52" /></div>
      </div>
    </Busy>
  ),
});
const SendTab = dynamic(() => import("./send-tab").then((m) => m.SendTab), {
  ssr: false,
  loading: () => (
    <Busy>
      <Line className="h-9 w-72" /><Line className="mt-4 h-3 w-2/3" /><div className="sheet-paper mt-6 max-w-xl space-y-4 p-6"><Line className="h-4 w-40" /><Line className="h-24 w-full" /><Line className="h-10 w-48" /></div>
    </Busy>
  ),
});
const TrackingTab = dynamic(() => import("./tracking-tab").then((m) => m.TrackingTab), {
  ssr: false,
  loading: () => (
    <Busy>
      <Line className="h-10 w-80 max-w-full" /><Line className="my-5 h-4 w-2/3" /><Rows n={4} />
    </Busy>
  ),
});

const TABS = { recipients: RecipientsTab, chat: ChatTab, send: SendTab, tracking: TrackingTab } as const;
export type Tab = keyof typeof TABS;

export function TabLoader({ tab, campaignId }: { tab: Tab; campaignId: string }) {
  const Active = TABS[tab];
  return <Active campaignId={campaignId} />;
}

"use client";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// Each tab is its own chunk, fetched only when that tab is open. ssr:false is allowed here because this is a Client Component;
// the skeleton is what the server renders and what shows while the chunk loads.
const Rows = ({ n }: { n: number }) => <>{Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)}</>;

const RecipientsTab = dynamic(() => import("./recipients-tab").then((m) => m.RecipientsTab), {
  ssr: false,
  loading: () => (
    <div className="space-y-3">
      <Skeleton className="h-6 w-40" /><Skeleton className="h-4 w-3/4" /><Skeleton className="h-36 w-full" /><Skeleton className="h-9 w-48" />
      <Skeleton className="mt-6 h-6 w-48" /><Rows n={3} />
    </div>
  ),
});
const ChatTab = dynamic(() => import("./chat-tab").then((m) => m.ChatTab), {
  ssr: false,
  loading: () => (
    <div className="space-y-3">
      <Skeleton className="h-6 w-20" /><Skeleton className="h-44 w-full" />
      <div className="flex gap-2"><Skeleton className="h-16 flex-1" /><Skeleton className="h-9 w-16" /></div>
    </div>
  ),
});
const SendTab = dynamic(() => import("./send-tab").then((m) => m.SendTab), {
  ssr: false,
  loading: () => (
    <div className="max-w-xl space-y-4">
      <Skeleton className="h-6 w-20" /><Skeleton className="h-4 w-3/4" /><Skeleton className="h-64 w-full" />
    </div>
  ),
});
const TrackingTab = dynamic(() => import("./tracking-tab").then((m) => m.TrackingTab), {
  ssr: false,
  loading: () => (
    <div className="space-y-3">
      <Skeleton className="h-7 w-28" /><Skeleton className="h-5 w-2/3" /><Rows n={4} />
    </div>
  ),
});

const TABS = { recipients: RecipientsTab, chat: ChatTab, send: SendTab, tracking: TrackingTab } as const;
export type Tab = keyof typeof TABS;

export function TabLoader({ tab, campaignId }: { tab: Tab; campaignId: string }) {
  const Active = TABS[tab];
  return <Active campaignId={campaignId} />;
}

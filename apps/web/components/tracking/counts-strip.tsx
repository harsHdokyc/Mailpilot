import Link from "next/link";
import { cn } from "@/lib/utils";
import type { countRows } from "@/lib/tracking";

type Counts = ReturnType<typeof countRows>;

export function CountsStrip({ c, canRead }: { c: Counts; canRead: boolean }) {
  const cells: { k: string; v: number; cls?: string; label?: string }[] = [
    { k: "Scheduled", v: c.scheduled },
    { k: "Sent", v: c.sent },
    { k: "Replied", v: c.replied, cls: "text-moss" },
    { k: "Bounced", v: c.bounced },
    { k: "Failed", v: c.failed },
    { k: "Needs attention", v: c.attention, cls: "text-amber" },
  ];
  return (
    <dl className="grid grid-cols-2 border-y border-foreground sm:grid-cols-3 lg:grid-cols-6">
      {cells.map((x) => (
        <div key={x.k} className="border-border px-4 py-5 first:pl-0 max-lg:border-b lg:border-l lg:first:border-l-0">
          <dt className={cn("eyebrow", x.cls)}>{x.k}</dt>
          <dd className={cn("mt-4 font-serif text-[64px] leading-none tracking-tight tabular-nums", x.cls)}>
            {x.k === "Replied" && !canRead ? (
              <Link href="/settings" className="block text-sm font-sans leading-snug tracking-normal text-ink2 underline underline-offset-4">Connect read access to track replies</Link>
            ) : x.v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

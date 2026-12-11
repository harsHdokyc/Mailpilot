"use client";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type Stage = "recipients" | "chat" | "send" | "tracking";
const STAGES: { key: Stage; label: string }[] = [
  { key: "recipients", label: "Recipients" },
  { key: "chat", label: "Chat" },
  { key: "send", label: "Send" },
  { key: "tracking", label: "Tracking" },
];

/** Recipients -> Chat -> Send -> Tracking as connected nodes. `current` is the open tab; `done` the stages the data says are finished. */
export function Journey({ campaignId, current, done, recipients, onSelect }: { campaignId: string; current: Stage; done: Partial<Record<Stage, boolean>>; recipients: number; onSelect?: (s: Stage) => void }) {
  return (
    <nav aria-label="Campaign steps" className="my-7 overflow-x-auto pb-2 sm:mb-10">
      <ol className="flex w-full min-w-max items-center">
        {STAGES.map((s, i) => {
          const cur = s.key === current;
          const isDone = !!done[s.key] && !cur;
          return (
            <li key={s.key} className={cn("flex items-center", i > 0 && "sm:flex-1")}>
              {i > 0 && <span aria-hidden className={cn("mx-3 h-[1.5px] w-8 sm:mx-4 sm:min-w-10 sm:flex-1", done[STAGES[i - 1].key] ? "bg-foreground" : "bg-nude")} />}
              <Link
                href={`/campaigns/${campaignId}?tab=${s.key}`}
                // a plain click switches the tab in place; ctrl/cmd/middle-click still open the link normally
                onClick={(e) => { if (onSelect && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); onSelect(s.key); } }}
                aria-current={cur ? "step" : undefined}
                aria-label={`${i + 1}. ${s.label}${isDone ? " (done)" : ""}`}
                className={cn("flex items-center gap-3 rounded-full text-[15px]", cur ? "font-semibold text-foreground" : isDone ? "text-foreground" : "text-ink3 hover:text-foreground")}
              >
                <span
                  className={cn(
                    "grid size-[30px] place-items-center rounded-full border-[1.5px] font-mono text-xs font-medium",
                    cur ? "border-signal bg-signal text-white shadow-[0_0_0_5px_var(--signal-soft)]" : isDone ? "border-foreground bg-foreground text-background" : "border-nude bg-background",
                  )}
                >
                  {isDone ? "✓" : i + 1}
                </span>
                <span className={cn(!cur && "max-sm:sr-only")}>{s.label}</span>
                {s.key === "recipients" && recipients > 0 && <span className="eyebrow max-sm:hidden">{recipients}</span>}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

import Link from "next/link";
import type { CampaignSummary } from "@/lib/overview";
import { DeleteCampaign } from "@/components/campaigns/delete-campaign";
import { cn } from "@/lib/utils";

const SEGMENTS = 30;

// Segmented bar: replied (green), sent (ink), failed (red), rest empty. Scaled so any size fits 30 ticks.
export function Seg({ c }: { c: Pick<CampaignSummary, "total" | "sent" | "replied" | "failed"> }) {
  const n = Math.min(c.total || SEGMENTS, SEGMENTS);
  const scale = (v: number) => (c.total ? Math.round((v / c.total) * n) : 0);
  const r = scale(c.replied), s = scale(c.sent), f = scale(c.failed);
  return (
    <div className="seg" aria-hidden>
      {Array.from({ length: n }, (_, i) => <i key={i} className={i < r ? "r" : i < s ? "s" : i < s + f ? "f" : ""} />)}
    </div>
  );
}

const fmtStart = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(iso));
const fmtDate = (iso: string | null, tz: string) => (iso ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: tz }).format(new Date(iso)) : "");
const pct = (n: number | null) => (n === null ? "—" : `${n}%`);

function status(c: CampaignSummary, tz: string) {
  switch (c.state) {
    case "sending": return { glyph: "glyph-live", text: "Sending" };
    case "scheduled": return { glyph: "glyph-sched", text: `Scheduled · ${c.startsAt ? fmtStart(c.startsAt, tz) : ""}` };
    case "paused": return { glyph: "glyph-attn", text: "Paused" };
    case "done": return { glyph: "glyph-sent", text: "Done" };
    default: return { glyph: "glyph-attn", text: c.total ? "Draft" : "Draft · add recipients" };
  }
}

// Drafts open on Recipients, everything that has been sent opens on Tracking.
const hrefFor = (c: CampaignSummary) => `/campaigns/${c.id}${c.state === "draft" ? "" : "?tab=tracking"}`;

export function CampaignLedger({ rows, tz, size = "lg", deletable }: { rows: CampaignSummary[]; tz: string; size?: "sm" | "lg"; deletable?: boolean }) {
  return (
    <div className="border-t border-foreground">
      {rows.map((c, i) => {
        const st = status(c, tz);
        const awaiting = c.state === "draft" || c.state === "scheduled";
        return (
          <div key={c.id} className="group relative">
          <Link
            href={hrefFor(c)}
            className={cn(
              "ledger-row grid items-center gap-x-3 border-b border-border pr-1.5",
              "grid-cols-[40px_minmax(0,1fr)_auto] lg:grid-cols-[48px_minmax(0,1fr)_170px_272px_76px_150px_24px]",
              size === "lg" ? "min-h-[92px]" : "min-h-[76px]",
            )}
          >
            <span className="eyebrow">{String(i + 1).padStart(2, "0")}</span>
            <span>
              <span className={cn("block font-serif leading-[1.1] tracking-tight", size === "lg" ? "text-[32px]" : "text-[26px]")}>{c.name}</span>
              {size === "lg" && <span className="mt-1 block font-mono text-xs text-ink3">{c.total} recipient{c.total === 1 ? "" : "s"}{c.createdAt ? ` · created ${fmtDate(c.createdAt, tz)}` : ""}</span>}
            </span>
            <span className="flex items-center text-sm"><i className={cn("glyph", st.glyph)} />{st.text}</span>
            <span className="max-lg:hidden"><Seg c={c} /></span>
            <span className="font-mono text-sm tabular-nums max-lg:hidden">{pct(c.pct)}</span>
            <span className="font-mono text-xs text-ink2 max-lg:hidden">
              {awaiting && !c.sent ? (c.state === "scheduled" ? "awaiting send" : "—") : <>A <b className="text-foreground">{pct(c.a.pct)}</b> · B <b className="text-foreground">{pct(c.b.pct)}</b></>}
            </span>
            <span className="text-right max-lg:hidden" aria-hidden>→</span>
          </Link>
          {deletable && (
            <DeleteCampaign
              id={c.id} name={c.name} recipients={c.total} sending={c.state === "sending" || c.state === "scheduled"} variant="icon"
              className="absolute right-9 top-1/2 -translate-y-1/2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 max-lg:right-1 max-lg:opacity-100"
            />
          )}
          </div>
        );
      })}
    </div>
  );
}

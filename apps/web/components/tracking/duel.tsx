import Link from "next/link";
import { abVerdict } from "@/lib/tracking";
import type { StatsRow } from "@/lib/queries";
import { cn } from "@/lib/utils";

const arm = (rows: StatsRow[], v: "A" | "B") => rows.filter((r) => r.variant === v).reduce((a, r) => ({ sent: a.sent + r.sent, replied: a.replied + r.replied }), { sent: 0, replied: 0 });
const pct = (a: { sent: number; replied: number }) => (a.sent ? (a.replied / a.sent) * 100 : null);

function Side({ v, a, lead, className }: { v: string; a: { sent: number; replied: number }; lead: boolean; className?: string }) {
  const p = pct(a);
  return (
    <div className={cn("py-8", className)}>
      <p className="eyebrow">Variant {v}</p>
      <p className={cn("mt-4 font-serif text-[clamp(64px,9vw,140px)] leading-[0.9] tracking-tight tabular-nums", lead && "text-moss")}>{p === null ? "—" : `${p.toFixed(1)}%`}</p>
      <div className="mt-5 h-2 rounded-sm bg-nude" aria-hidden><div className={cn("h-full rounded-sm", lead ? "bg-moss" : "bg-foreground")} style={{ width: `${Math.max(p ?? 0, p ? 1 : 0)}%` }} /></div>
      <p className="mt-4 font-mono text-sm text-ink2">{a.replied} repl{a.replied === 1 ? "y" : "ies"} · n = {a.sent} sent</p>
    </div>
  );
}

// PRD F9: two reply rates with n beside each; an honest verdict, never a winner on small samples.
export function Duel({ rows, canRead }: { rows: StatsRow[]; canRead: boolean }) {
  if (!canRead) return <p className="border-t border-foreground py-8 text-sm text-ink2"><Link href="/settings" className="underline underline-offset-4">Connect read access to track replies</Link> and see which version works better.</p>;
  const a = arm(rows, "A"), b = arm(rows, "B");
  const v = abVerdict(a, b);
  return (
    <section aria-label="A/B comparison" className="border-t border-foreground">
      <div className="grid sm:grid-cols-2">
        <Side v="A" a={a} lead={v.kind === "a"} className="sm:border-r sm:border-border sm:pr-10" />
        <Side v="B" a={b} lead={v.kind === "b"} className="sm:pl-10" />
      </div>
      <p className="font-mono text-sm text-ink2">{v.text}</p>
    </section>
  );
}

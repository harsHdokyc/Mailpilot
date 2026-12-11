import type { SendPlan } from "@/lib/send-plan";

const hhmm = (d: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(d);
const dayLabel = (d: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(d);
const sameDay = (a: Date, b: Date, tz: string) => dayLabel(a, tz) === dayLabel(b, tz);

function Stat({ label, value }: { label: string; value: string }) {
  return <div><div className="eyebrow">{label}</div><div className="mt-2 font-serif text-[40px] leading-none tracking-tight">{value}</div></div>;
}

// "How it will go out": one timeline for a single day, a per-day list when it spans several days.
export function Projection({ plan, count, gap, limit, tz, now, empty }: { plan: SendPlan | null; count: number; gap: number; limit: number; tz: string; now: Date; empty: string }) {
  const { times } = plan ?? { times: [] };
  const first = times[0];
  const stamp = (d: Date) => (sameDay(d, now, tz) ? hhmm(d, tz) : `${dayLabel(d, tz)} ${hhmm(d, tz)}`);
  const span = plan ? plan.last.getTime() - plan.first.getTime() : 0;
  const x = (d: Date) => (span ? 4 + ((d.getTime() - first.getTime()) / span) * 92 : 4);
  const ticks = plan ? [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (times.length - 1))))] : [];
  const groups = new Map<string, Date[]>();
  if (plan && plan.days > 1) for (const t of times) groups.set(dayLabel(t, tz), [...(groups.get(dayLabel(t, tz)) ?? []), t]);
  const perDay = [...groups];

  return (
    <section aria-labelledby="proj-h">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="proj-h" className="font-serif text-[34px] leading-none tracking-tight">How it will go out</h2>
        <span className="eyebrow text-right">{count} email{count === 1 ? "" : "s"} · {gap} min gap</span>
      </div>
      <div className="mt-6 border-t border-foreground" />
      {!plan ? (
        <p className="py-12 text-sm text-ink2">{empty}</p>
      ) : plan.days === 1 ? (
        <div role="img" aria-label={`${times.length} emails from ${hhmm(plan.first, tz)} to ${hhmm(plan.last, tz)}`} className="relative mt-10 h-[84px]">
          {times.map((t, i) => <i key={i} className={`glyph absolute top-0 -translate-x-1/2 ${i === 0 ? "glyph-live" : "glyph-sched"}`} style={{ left: `${x(t)}%`, margin: 0, width: i === 0 ? 14 : 11, height: i === 0 ? 14 : 11 }} />)}
          {ticks.map((i) => <span key={i} className="absolute top-8 -translate-x-1/2 font-mono text-xs text-ink2" style={{ left: `${x(times[i])}%` }}>{hhmm(times[i], tz)}</span>)}
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-border" aria-label="Planned send days">
          {perDay.slice(0, 7).map(([day, ts]) => (
            <li key={day} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="w-28 shrink-0">{day}</span>
              <span className="seg flex-1 overflow-hidden" aria-hidden>{Array.from({ length: Math.min(ts.length, 30) }, (_, i) => <i key={i} className="s" />)}</span>
              <span className="font-mono text-xs text-ink2">{ts.length} · {hhmm(ts![0], tz)}–{hhmm(ts![ts.length - 1], tz)}</span>
            </li>
          ))}
          {perDay.length > 7 && <li className="py-2.5 font-mono text-xs text-ink3">+ {perDay.length - 7} more days</li>}
        </ul>
      )}
      <div className="mt-8 flex flex-wrap gap-x-14 gap-y-6">
        <Stat label="Starts" value={plan ? stamp(plan.first) : "-"} />
        <Stat label="Last email" value={plan ? `~${stamp(plan.last)}` : "-"} />
        <Stat label="Daily limit used" value={plan ? `${plan.perDayMax} / ${limit}` : "-"} />
      </div>
    </section>
  );
}

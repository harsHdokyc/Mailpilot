"use client";
import { useEffect, useState } from "react";
import type { TodaySend } from "@/lib/overview";

const HOUR = 3600_000;

// Today's timeline: every email as a dot on the clock (filled = sent, green = replied, hollow = queued), a red "now" line.
export function Runway({ sends, upcoming, dayStart, nextAt, tz }: { sends: TodaySend[]; upcoming: string[]; dayStart: string; nextAt: string | null; tz: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const day0 = new Date(dayStart).getTime();
  const all = [...sends.map((s) => new Date(s.at).getTime()), ...upcoming.map((u) => new Date(u).getTime()), now ?? day0 + 12 * HOUR];
  // axis: one hour before the first event to one hour after the last, at least 6 hours wide, snapped to local hours
  let from = day0 + Math.max(0, Math.floor((Math.min(...all) - day0) / HOUR) - 1) * HOUR;
  let to = day0 + Math.ceil((Math.max(...all) - day0) / HOUR + 1) * HOUR;
  if (to - from < 6 * HOUR) to = from + 6 * HOUR;
  to = Math.min(to, day0 + 24 * HOUR);
  from = Math.max(day0, Math.min(from, to - 6 * HOUR));
  const x = (t: number) => `${((t - from) / (to - from)) * 100}%`;
  const hourLabel = (t: number) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(t));
  const ticks: number[] = [];
  for (let t = from; t <= to; t += HOUR) ticks.push(t);

  return (
    <div className="relative mt-5 h-[330px] overflow-x-clip border-b border-border border-t border-t-foreground" role="img" aria-label={`${sends.length} sent today, ${upcoming.length} still queued`}>
      {ticks.map((t) => (
        <div key={t} className="absolute inset-y-0 border-l border-dashed border-border" style={{ left: x(t) }}>
          <b className="absolute bottom-2.5 left-1.5 font-mono text-[11px] font-medium text-ink3">{hourLabel(t)}</b>
        </div>
      ))}
      {sends.map((s, i) => {
        const t = new Date(s.at).getTime();
        return (
          <span key={`s${i}`}>
            <i className={s.replied ? "absolute top-[199px] size-[13px] -translate-x-1/2 rounded-full bg-moss shadow-[0_0_0_4px_var(--moss-soft)]" : "absolute top-[200px] size-[11px] -translate-x-1/2 rounded-full bg-foreground"} style={{ left: x(t) }} />
            {s.replied && (
              <i className="absolute bottom-[124px] w-px -translate-x-1/2 bg-moss" style={{ left: x(t), height: 60 + (i % 3) * 34 }}>
                <span className="absolute bottom-full left-[-4px] whitespace-nowrap pb-1 font-mono text-[11px] font-medium text-moss">{s.name ?? "reply"}</span>
              </i>
            )}
          </span>
        );
      })}
      {upcoming.map((u, i) => <i key={`u${i}`} className="absolute top-[200px] size-[11px] -translate-x-1/2 rounded-full border-[1.5px] border-ink3 bg-background" style={{ left: x(new Date(u).getTime()) }} />)}
      {nextAt && new Date(nextAt).getTime() <= to && <span className="absolute top-[236px] -translate-x-1/2 whitespace-nowrap font-mono text-[11px] font-medium text-ink2" style={{ left: x(new Date(nextAt).getTime()) }}>next {hourLabel(new Date(nextAt).getTime())}</span>}
      {now !== null && now >= from && now <= to && (
        <div className="absolute inset-y-0 w-0.5 bg-signal" style={{ left: x(now) }}>
          <span className="absolute left-2 top-2.5 whitespace-nowrap font-mono text-[11px] font-semibold text-signal">now {hourLabel(now)}</span>
        </div>
      )}
      {!sends.length && !upcoming.length && <p className="absolute inset-x-0 top-24 text-center font-serif text-2xl text-ink3">Nothing has gone out today.</p>}
    </div>
  );
}

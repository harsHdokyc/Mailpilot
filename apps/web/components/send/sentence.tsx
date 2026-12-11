"use client";
import { cn } from "@/lib/utils";

export const GAPS = [2, 3, 5, 10];
export type SendSettings = { limit: number; gap: number; useWindow: boolean; wStart: string; wEnd: string; mode: "now" | "schedule"; startAt: string };

const pill = (on: boolean) =>
  cn("inline-flex h-[1.5rem] min-w-[1.5rem] items-center justify-center rounded-full border px-2 align-middle font-sans text-[0.8rem] leading-none tracking-normal transition-colors",
    on ? "border-foreground bg-foreground text-background" : "border-border bg-card text-ink2 hover:border-foreground hover:text-foreground");
const field = "border-0 border-b-2 border-foreground bg-transparent text-center font-serif italic outline-none focus-visible:border-signal";
const small = "h-9 rounded-md border border-input bg-card px-2 font-sans text-sm not-italic text-foreground";

// "Send [30] emails a day, one every [2|3|5|10] minutes, [any time of day], starting [now|schedule...]."
export function Sentence({ s, set, tz, disabled }: { s: SendSettings; set: (p: Partial<SendSettings>) => void; tz: string; disabled?: boolean }) {
  return (
    <div>
      <p className="font-serif text-[clamp(28px,4vw,60px)] leading-[1.35] tracking-tight">
        Send{" "}
        <span className="inline-block align-baseline">
          <input
            type="number" min={1} max={100} inputMode="numeric" aria-label="Emails per day (1 to 100)" disabled={disabled}
            value={s.limit || ""} onChange={(e) => set({ limit: Number(e.target.value) })}
            className={cn(field, "w-[2.2ch] min-w-[2.2ch] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none")}
            style={{ width: `${Math.max(2, String(s.limit || "").length) + 0.4}ch` }}
          />
        </span>{" "}
        <span className="eyebrow mr-2 align-middle" aria-hidden>per day</span>
        emails a day, one every{" "}
        <span role="group" aria-label="Minutes between emails" className="mx-1 inline-flex items-center gap-1.5 align-middle">
          {GAPS.map((g) => <button key={g} type="button" aria-pressed={s.gap === g} disabled={disabled} onClick={() => set({ gap: g })} className={pill(s.gap === g)}>{g}</button>)}
        </span>
        minutes,{" "}
        {s.useWindow ? (
          <span className="inline-flex flex-wrap items-center gap-x-2 align-middle font-serif italic">
            between
            <input type="time" aria-label={`Window start (${tz} time)`} value={s.wStart} onChange={(e) => set({ wStart: e.target.value })} className={small} disabled={disabled} />
            and
            <input type="time" aria-label={`Window end (${tz} time)`} value={s.wEnd} onChange={(e) => set({ wEnd: e.target.value })} className={small} disabled={disabled} />
            <button type="button" onClick={() => set({ useWindow: false })} disabled={disabled} className={cn(pill(false), "not-italic")} aria-label="Remove sending window, send at any time of day">any time</button>
          </span>
        ) : (
          <button type="button" aria-expanded="false" onClick={() => set({ useWindow: true })} disabled={disabled} className={cn(field, "px-1 hover:border-signal")}>
            any time of day<small className="ml-1 align-middle font-sans text-[0.4em] not-italic text-ink3" aria-hidden>▾</small>
          </button>
        )}
        , starting{" "}
        <span role="group" aria-label="When to start" className="mx-1 inline-flex items-center gap-1.5 align-middle">
          <button type="button" aria-pressed={s.mode === "now"} disabled={disabled} onClick={() => set({ mode: "now" })} className={pill(s.mode === "now")}>now</button>
          <button type="button" aria-pressed={s.mode === "schedule"} disabled={disabled} onClick={() => set({ mode: "schedule" })} className={pill(s.mode === "schedule")}>schedule…</button>
        </span>
        {s.mode === "schedule" && (
          <input type="datetime-local" aria-label="Start date and time" value={s.startAt} onChange={(e) => set({ startAt: e.target.value })} className={cn(small, "mr-1 align-middle")} disabled={disabled} />
        )}
        .
      </p>
      <p className="eyebrow mt-3.5 leading-relaxed">
        Every gap gets ±30% random jitter so it never looks like a machine.
        {s.useWindow && <> Hours are in {tz || "..."} time.</>}
      </p>
    </div>
  );
}

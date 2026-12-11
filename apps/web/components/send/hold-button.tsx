"use client";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const HOLD_MS = 1000;

// Press and hold (pointer, or Space/Enter) for one second to fire. Reduced motion: a plain click followed by a confirm step.
export function HoldButton({ label, onFire, disabled, reason, pending }: { label: string; onFire: () => void; disabled?: boolean; reason?: React.ReactNode; pending?: boolean }) {
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState("");
  const [reduced, setReduced] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const raf = useRef(0);
  const start = useRef(0);
  const holding = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => { mq.removeEventListener("change", on); cancelAnimationFrame(raf.current); };
  }, []);

  const cancel = useCallback((announce = true) => {
    if (!holding.current) return;
    holding.current = false;
    cancelAnimationFrame(raf.current);
    setProgress(0);
    if (announce) setNote("Released early, nothing was sent.");
  }, []);

  const begin = useCallback(() => {
    if (holding.current || disabled || pending) return;
    holding.current = true;
    start.current = performance.now();
    setNote("Holding. Keep holding for one second to send.");
    const tick = (now: number) => {
      const p = Math.min(1, (now - start.current) / HOLD_MS);
      setProgress(p);
      if (p >= 1) { holding.current = false; setProgress(0); setNote("Sending."); onFire(); return; }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [disabled, pending, onFire]);

  const off = disabled || pending;
  const base = "relative flex h-[76px] w-full items-center justify-between overflow-hidden rounded-full bg-foreground px-8 font-serif text-[28px] tracking-tight text-background select-none touch-none disabled:cursor-not-allowed disabled:opacity-50 max-sm:text-[24px]";

  return (
    <div>
      {reduced ? (
        confirming ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => { setConfirming(false); setNote("Sending."); onFire(); }} disabled={off} className={cn(base, "bg-signal")}>
              <span>Confirm: {label}</span><span aria-hidden>→</span>
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-full border border-foreground px-6 text-sm">Cancel</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} disabled={off} aria-describedby="hold-reason" className={base}>
            <span>{label}</span><span aria-hidden>→</span>
          </button>
        )
      ) : (
        <button
          type="button" disabled={off} aria-describedby="hold-reason" className={base}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); begin(); }}
          onPointerUp={() => cancel()} onPointerCancel={() => cancel()} onPointerLeave={() => cancel()}
          onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) begin(); } }}
          onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") cancel(); }}
          onBlur={() => cancel()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <span aria-hidden className="absolute inset-y-0 left-0 bg-signal" style={{ width: `${progress * 100}%` }} />
          <span className="relative">{pending ? "Sending…" : label}</span><span className="relative" aria-hidden>→</span>
        </button>
      )}
      <p id="hold-reason" className="eyebrow mt-3.5 text-center leading-relaxed">
        {disabled ? reason : reduced ? "Press, then confirm · you can pause from Tracking any time" : "Press and hold for one second · you can pause from Tracking any time"}
      </p>
      <p role="status" aria-live="polite" className="sr-only">{note}</p>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";

// Live "mm:ss until the next send". Ticks once a second; at 0 it shows "any second" until the next server refresh brings a new time.
export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <span className="roll">--:--</span>;
  const s = Math.max(0, Math.round((new Date(to).getTime() - now) / 1000));
  if (s === 0) return <span className="roll">any second</span>;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return <span className="roll tabular-nums">{h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`}</span>;
}

// A number that replays a short rise animation whenever its value changes (React remounts it through `key`).
export function Roll({ value }: { value: number }) {
  return <span key={value} className="roll animate-in fade-in slide-in-from-bottom-2 duration-500">{value}</span>;
}

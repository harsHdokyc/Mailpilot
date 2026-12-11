"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// The page frame (and its margin column) stays mounted while pages change; each page "writes" its own vertical label into the slot.
export function MarginLabel({ children }: { children: string }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById("margin-slot")), []);
  if (!slot) return null;
  return createPortal(
    <span key={children} className="eyebrow absolute left-1/2 top-10 -translate-x-1/2 rotate-180 whitespace-nowrap tracking-[0.14em] animate-in fade-in duration-300 [writing-mode:vertical-rl]">{children}</span>,
    slot,
  );
}

"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { campaignsOptions, settingsOptions, todayOptions } from "@/lib/page-queries";

const NAV = [
  { key: "today", href: "/dashboard", label: "Today" },
  { key: "campaigns", href: "/campaigns", label: "Campaigns" },
  { key: "settings", href: "/settings", label: "Settings" },
] as const;
type Key = (typeof NAV)[number]["key"];

const activeKey = (path: string): Key => (path.startsWith("/campaigns") ? "campaigns" : path.startsWith("/settings") ? "settings" : "today");

/** Top navigation. One dark capsule slides between the links instead of each link repainting; hovering a link warms its data. */
export function NavPill() {
  const path = usePathname();
  const active = activeKey(path);
  const qc = useQueryClient();
  const links = useRef<Partial<Record<Key, HTMLAnchorElement | null>>>({});
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const [animate, setAnimate] = useState(false); // off for the first measurement so the capsule does not fly in from the corner

  useLayoutEffect(() => {
    const measure = () => {
      const el = links.current[active];
      if (el) setBox({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure); // link widths change when the web font arrives
    return () => window.removeEventListener("resize", measure);
  }, [active]);
  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const warm = (k: Key) => {
    if (k === "today") { void qc.prefetchQuery(todayOptions()); void qc.prefetchQuery(campaignsOptions()); }
    if (k === "campaigns") void qc.prefetchQuery(campaignsOptions());
    if (k === "settings") void qc.prefetchQuery(settingsOptions());
  };

  return (
    <nav className="relative flex gap-1" aria-label="Main">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 rounded-full bg-foreground"
        style={{ left: box?.left ?? 0, width: box?.width ?? 0, opacity: box ? 1 : 0, transition: animate ? "left .4s cubic-bezier(.2,.8,.2,1), width .4s cubic-bezier(.2,.8,.2,1)" : "none" }}
      />
      {NAV.map((n) => (
        <Link
          key={n.key}
          ref={(el) => { links.current[n.key] = el; }}
          href={n.href}
          aria-current={n.key === active ? "page" : undefined}
          onPointerEnter={() => warm(n.key)}
          onFocus={() => warm(n.key)}
          className={cn("relative z-10 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-300 max-md:px-2.5", n.key === active ? "text-background" : "text-ink2 hover:text-foreground")}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

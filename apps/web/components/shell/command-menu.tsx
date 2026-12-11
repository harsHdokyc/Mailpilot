"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { toggleTheme } from "./theme-toggle";

type Recent = { id: string; name: string };

// ⌘K / Ctrl+K: jump anywhere, start a campaign, switch theme, sign out.
export function CommandMenu({ recent }: { recent: Recent[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const signOut = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const run = (fn: () => void) => () => { setOpen(false); fn(); };
  const go = (href: string) => run(() => router.push(href));
  const item = "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-sm text-ink2 data-[selected=true]:bg-secondary data-[selected=true]:text-foreground";
  const heading = "[&_[cmdk-group-heading]]:eyebrow [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-4";

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-7 rounded-full border border-border bg-card py-1.5 pl-3.5 pr-2.5 text-sm text-ink3 transition-colors hover:text-foreground max-md:gap-2 max-md:px-3" aria-label="Search or jump to">
        <span className="max-md:hidden">Search or jump to…</span>
        <kbd className="rounded-[5px] border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-ink2 max-md:hidden">⌘K</kbd>
        <Search className="hidden size-4 max-md:block" aria-hidden />
      </button>
      <form ref={signOut} action="/auth/signout" method="post" hidden />
      <Command.Dialog open={open} onOpenChange={setOpen} label="Command menu" overlayClassName="fixed inset-0 z-[60] bg-foreground/30 backdrop-blur-[2px]" contentClassName="fixed left-1/2 top-[18vh] z-[61] w-[min(620px,92vw)] -translate-x-1/2 overflow-hidden rounded-md border border-border bg-card shadow-[0_30px_60px_-20px_rgb(16_16_16/0.45)]">
        <Command.Input autoFocus placeholder="Type a command or search campaigns…" className="w-full border-b border-border bg-transparent px-5 py-4 font-serif text-2xl outline-none placeholder:text-ink3" />
        <Command.List className={`max-h-[50vh] overflow-auto p-2 ${heading}`}>
          <Command.Empty className="px-4 py-8 text-center text-sm text-ink3">Nothing matches.</Command.Empty>
          <Command.Group heading="Go to">
            <Command.Item className={item} onSelect={go("/dashboard")}>Today</Command.Item>
            <Command.Item className={item} onSelect={go("/campaigns")}>Campaigns</Command.Item>
            <Command.Item className={item} onSelect={go("/settings")}>Settings · Gmail access</Command.Item>
          </Command.Group>
          <Command.Group heading="Actions">
            <Command.Item className={item} onSelect={go("/campaigns#new")}>Start a new campaign</Command.Item>
            <Command.Item className={item} onSelect={run(toggleTheme)}>Switch light / dark</Command.Item>
            <Command.Item className={item} onSelect={run(() => signOut.current?.requestSubmit())}>Sign out</Command.Item>
          </Command.Group>
          {recent.length > 0 && (
            <Command.Group heading="Recent campaigns">
              {recent.map((c) => <Command.Item key={c.id} value={`campaign ${c.name}`} className={item} onSelect={go(`/campaigns/${c.id}`)}>{c.name}</Command.Item>)}
            </Command.Group>
          )}
        </Command.List>
      </Command.Dialog>
    </>
  );
}

"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { recentOptions, shellOptions } from "@/lib/page-queries";
import { CommandMenu } from "./command-menu";
import { NavPill } from "./nav-pill";
import { ThemeToggle } from "./theme-toggle";

/**
 * The signed-in frame: header + margin column. It lives in the (app) layout, so it stays mounted while pages change and only
 * the children (the main area) load. Its own data (avatar, sent-today ring, ⌘K list) is cached by TanStack Query.
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const { data: shell } = useQuery(shellOptions());
  const { data: recent } = useQuery(recentOptions());
  const pct = shell?.dailyLimit ? Math.min(100, Math.round((shell.sentToday / shell.dailyLimit) * 100)) : 0;

  return (
    <>
      <header className="sticky top-0 z-10 flex items-center gap-10 border-b border-border bg-background/90 px-10 py-4 backdrop-blur max-md:gap-2 max-md:px-3">
        <Link href="/dashboard" className="flex items-center gap-2.5 font-serif text-[26px] leading-none tracking-tight">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-[22px]" aria-hidden><path d="M3 11.5 21 3l-5.5 18-4-7.5z" /><path d="M11.5 13.5 21 3" stroke="var(--signal)" /></svg>
          <span className="max-md:hidden">MailPilot</span>
        </Link>
        <NavPill />
        <div className="ml-auto flex items-center gap-4 max-md:gap-2">
          <CommandMenu recent={recent ?? []} />
          <span className="flex min-w-[96px] items-center gap-2 font-mono text-xs text-ink2 max-md:hidden" title="Emails sent today">
            {shell ? (
              <>
                {shell.dailyLimit && <span className="grid size-[26px] place-items-center rounded-full" style={{ background: `conic-gradient(var(--signal) ${pct}%, var(--nude) 0)` }}><span className="size-[18px] rounded-full bg-background" /></span>}
                {shell.dailyLimit ? `${shell.sentToday} / ${shell.dailyLimit} today` : `${shell.sentToday} sent today`}
              </>
            ) : <span className="h-3 w-20 animate-pulse rounded bg-muted" aria-hidden />}
          </span>
          <ThemeToggle />
          <span className="grid size-8 place-items-center rounded-full bg-foreground font-mono text-xs font-semibold text-background max-[430px]:hidden" title={shell?.email ?? ""}>{shell?.initials ?? "··"}</span>
        </div>
      </header>
      <div className="grid min-h-[calc(100vh-66px)] grid-cols-[minmax(0,1fr)] md:grid-cols-[64px_minmax(0,1fr)]">
        <aside className="relative hidden border-r border-border md:block" aria-hidden>
          <div id="margin-slot" className="absolute inset-0" />
        </aside>
        <main className="max-w-[1376px] px-14 pb-20 pt-11 max-md:px-5 max-md:pt-8">{children}</main>
      </div>
    </>
  );
}

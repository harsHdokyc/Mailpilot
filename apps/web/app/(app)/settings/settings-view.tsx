"use client";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { settingsOptions, type SettingsData } from "@/lib/page-queries";
import { MarginLabel } from "@/components/shell/margin-label";
import { GmailPanel } from "./gmail-panel";
import { BodySkeleton } from "./loading";

const FLASH: Record<string, string> = {
  connected: "Gmail connected.",
  denied: "Google access was cancelled.",
  badstate: "The connect link expired or was invalid. Try again.",
  nosend: "Sending permission is required. Tick it and try again.",
  norefresh: "Google did not return a refresh token. Remove MailPilot at myaccount.google.com/permissions and retry.",
  error: "Could not connect Gmail. Try again.",
};

export function SettingsView() {
  const params = useSearchParams();
  const gmail = params.get("gmail");
  const ref = params.get("ref");
  const q = useQuery(settingsOptions());

  return (
    <>
      <MarginLabel>03 — Settings · Gmail</MarginLabel>
      <h1 className="max-w-[1080px] font-serif text-[clamp(44px,6vw,80px)] leading-none tracking-[-0.03em]">
        Your Gmail, <em className="text-signal">your rules.</em>
      </h1>
      {gmail && FLASH[gmail] && (
        <p role="status" className="sheet-paper mt-8 max-w-[1100px] p-4 text-sm">{FLASH[gmail]}{gmail === "error" && ref && /^[0-9a-f]{8}$/.test(ref) ? ` Reference: ${ref} (find it in logs/error.log).` : ""}</p>
      )}
      {q.error && !q.data ? (
        <p role="alert" className="mt-10 text-sm text-destructive">Could not load settings: {q.error.message}</p>
      ) : !q.data ? (
        <BodySkeleton />
      ) : (
        <SettingsBody data={q.data} />
      )}
    </>
  );
}

function SettingsBody({ data }: { data: SettingsData }) {
  const { conn, tz, name, email } = data;
  const connectedOn = conn?.connected_at ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: tz }).format(new Date(conn.connected_at)) : null;
  return (
    <div className="mt-14 grid max-w-[1100px] gap-10 lg:grid-cols-[260px_1fr] lg:gap-20">
      <nav aria-label="Settings sections" className="flex gap-6 font-medium text-ink3 lg:sticky lg:top-28 lg:grid lg:gap-3.5 lg:self-start">
        <a href="#gmail" className="text-foreground before:mr-1 before:text-signal before:content-['—']">Gmail access</a>
        <a href="#account" className="hover:text-foreground">Account</a>
      </nav>
      <div>
        <GmailPanel address={conn?.gmail_address ?? null} scopes={conn?.scopes ?? []} broken={conn?.status === "broken"} connectedOn={connectedOn} />
        <section id="account" className="mt-20 scroll-mt-28">
          <h2 className="border-b border-foreground pb-4 font-serif text-[34px] leading-[1.1] tracking-tight">Account</h2>
          <div className="flex flex-wrap items-center justify-between gap-4 py-7">
            <div className="min-w-0">
              {name && <p className="font-serif text-[28px] leading-tight">{name}</p>}
              <p className="break-all font-mono text-sm text-ink2">{email}</p>
            </div>
            <form action="/auth/signout" method="post">
              <button type="submit" className="rounded-full border border-foreground px-5 py-2 text-sm font-medium hover:bg-foreground hover:text-background">Sign out</button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/button";

const READ = "https://www.googleapis.com/auth/gmail.readonly";
const pill = "inline-flex items-center justify-center gap-2 rounded-full border px-5 py-2 text-sm font-medium transition-colors disabled:opacity-50 aria-busy:disabled:cursor-wait aria-busy:disabled:opacity-80";

function Perm({ title, tag, tagClass, children, switchEl }: { title: string; tag: string; tagClass?: string; children: React.ReactNode; switchEl: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 border-b border-border py-7 first:border-t first:border-t-foreground sm:grid-cols-[1fr_100px_64px] sm:gap-x-8">
      <div className="col-span-2 sm:col-span-1">
        <h3 className="font-serif text-[30px] leading-[1.1] tracking-tight">{title}</h3>
        <p className="mt-2 max-w-[52ch] text-ink2">{children}</p>
      </div>
      <span className={cn("eyebrow", tagClass)}>{tag}</span>
      <span className="justify-self-end">{switchEl}</span>
    </div>
  );
}

function Switch({ on, label, disabled, onClick, dim }: { on: boolean; label: string; disabled?: boolean; onClick?: () => void; dim?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn("relative h-[34px] w-[60px] rounded-full transition-colors", on ? "bg-foreground" : "bg-nude", dim)}
    >
      <span className={cn("absolute top-1 size-[26px] rounded-full shadow transition-[left]", on ? "left-[30px] bg-background" : "left-1 bg-card")} />
    </button>
  );
}

export function GmailPanel({ address, scopes, broken, connectedOn }: { address: string | null; scopes: string[]; broken: boolean; connectedOn: string | null }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const canRead = scopes.includes(READ);
  const [connecting, setConnecting] = useState(false);
  const connect = (withRead: boolean) => { setConnecting(true); window.location.href = `/api/gmail/connect?scopes=${withRead ? "send,read" : "send"}`; };
  // Back button from Google restores this page from cache with connecting still set.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => { if (e.persisted) setConnecting(false); };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  // Connection data comes from the server page (router.refresh() reloads it), so these are plain mutations, not queries.
  const call = useMutation({
    mutationFn: async ({ label, url, method }: { label: string; url: string; method: "POST" | "DELETE" }) => {
      const res = await fetch(url, { method });
      const body = res.status === 204 ? {} : await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${label} failed: ${body.error ?? res.status}`);
      return `${label}: done${body.to ? ` (sent to ${body.to})` : ""}`;
    },
    onSuccess: (_m, v) => { if (v.method === "DELETE") { setConfirming(false); router.refresh(); } },
  });
  const msg = call.error?.message ?? call.data;
  const busy = call.isPending || connecting;
  const running = call.isPending ? call.variables?.label : undefined; // which action is in flight

  return (
    <section id="gmail" className="scroll-mt-28">
      <div className="sheet-paper mb-12 flex flex-wrap items-center justify-between gap-4 px-7 py-6">
        <div className="min-w-0">
          <span className="eyebrow flex items-center"><i className={cn("glyph", address && !broken ? "glyph-replied" : "glyph-attn")} />{!address ? "Not connected" : broken ? "Access revoked" : "Connected"}</span>
          <div className="mt-2 break-all font-serif text-[clamp(24px,3vw,34px)] leading-tight">{address ?? "No Gmail linked yet"}</div>
          <div className="mt-2 font-mono text-xs text-ink3">{address ? `Tokens are stored encrypted${connectedOn ? ` · connected ${connectedOn}` : ""}` : "Connect Gmail to start sending."}</div>
          {broken && <div className="mt-2 text-sm text-destructive">Access was revoked at Google. Reconnect to keep sending.</div>}
        </div>
        <button type="button" onClick={() => connect(canRead)} disabled={busy} aria-busy={connecting || undefined} className={cn(pill, "border-foreground hover:bg-foreground hover:text-background")}>{connecting ? <><Spinner />Opening Google…</> : address ? "Reconnect" : "Connect Gmail"}</button>
      </div>

      <Perm title="Send emails" tag="Required" tagClass="!text-signal" switchEl={<Switch on label="Send emails (required, always on)" disabled dim="opacity-55" />}>
        Lets MailPilot send the campaign from your Gmail, one at a time, at the pace you set.
      </Perm>
      <Perm title="Read replies" tag="Optional" switchEl={<Switch on={canRead} label="Read replies" disabled={canRead || busy} onClick={() => connect(true)} />}>
        Lets MailPilot see replies in the same thread, so follow-ups stop and your reply numbers are real. Without it, Tracking shows “Connect read access to track replies”.
        {canRead ? <span className="mt-1 block font-mono text-xs text-ink3">Disconnect to remove it.</span> : <span className="mt-1 block font-mono text-xs text-ink3">Turning it on sends you to Google to approve.</span>}
      </Perm>
      <Perm title="Reply for me" tag="Later" switchEl={<Switch on={false} label="Reply for me (not available yet)" disabled dim="opacity-40" />}>
        Lets MailPilot answer replies on your behalf. Not available yet.
      </Perm>

      {address && (
        <div className="mt-14 border-t border-foreground py-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-[52ch]">
              <div className="font-serif text-[28px] leading-tight">Disconnect Gmail</div>
              <p className="mt-1 text-ink2">Deletes the saved tokens here and revokes access at Google. Campaigns stay, sending stops.</p>
            </div>
            {confirming ? (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm disconnect">
                <span className="text-sm">Disconnect {address}?</span>
                <button type="button" disabled={busy} onClick={() => call.mutate({ label: "Disconnect", url: "/api/gmail", method: "DELETE" })} aria-busy={running === "Disconnect" || undefined} className={cn(pill, "border-signal bg-signal text-background")}>{running === "Disconnect" ? <><Spinner />Disconnecting…</> : "Yes, disconnect"}</button>
                <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={cn(pill, "border-border hover:border-foreground")}>Cancel</button>
              </div>
            ) : (
              <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={cn(pill, "border-signal text-signal hover:bg-signal hover:text-background")}>Disconnect</button>
            )}
          </div>
          <div className="mt-6">
            <button type="button" disabled={busy} onClick={() => call.mutate({ label: "Test email", url: "/api/gmail/test", method: "POST" })} aria-busy={running === "Test email" || undefined} className={cn(pill, "border-border hover:border-foreground")}>{running === "Test email" ? <><Spinner />Sending…</> : "Send test email to myself"}</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className="mt-4 text-sm">{msg}</p>}
    </section>
  );
}

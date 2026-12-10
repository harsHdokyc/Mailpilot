"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

const READ = "https://www.googleapis.com/auth/gmail.readonly";

export function GmailPanel({ address, scopes, broken }: { address: string | null; scopes: string[]; broken: boolean }) {
  const router = useRouter();
  const [read, setRead] = useState(scopes.includes(READ));

  const connect = () => {
    window.location.href = `/api/gmail/connect?scopes=${read ? "send,read" : "send"}`;
  };

  // Connection data comes from the server page (router.refresh() reloads it), so these are plain mutations, not queries.
  const call = useMutation({
    mutationFn: async ({ label, url, method }: { label: string; url: string; method: "POST" | "DELETE" }) => {
      const res = await fetch(url, { method });
      const body = res.status === 204 ? {} : await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${label} failed: ${body.error ?? res.status}`);
      return `${label}: done${body.to ? ` (sent to ${body.to})` : ""}`;
    },
    onSuccess: (_m, v) => { if (v.method === "DELETE") router.refresh(); },
  });
  const msg = call.error?.message ?? call.data;
  const busy = call.isPending;

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Gmail</h2>
      {address && <p className="text-sm">Connected as <b>{address}</b>{broken && " — access was revoked, reconnect below"}</p>}
      <fieldset className="space-y-2 rounded-md border p-4">
        <legend className="px-1 text-sm font-medium">Permissions</legend>
        <div className="flex items-center gap-2"><Checkbox id="p-send" checked disabled /><Label htmlFor="p-send">Send emails (required)</Label></div>
        <div className="flex items-center gap-2"><Checkbox id="p-read" checked={read} onCheckedChange={(c) => setRead(c === true)} /><Label htmlFor="p-read">Read replies (to track who answered)</Label></div>
        <div className="flex items-center gap-2 text-muted-foreground"><Checkbox id="p-reply" disabled /><Label htmlFor="p-reply">Reply for me (later)</Label></div>
      </fieldset>
      {!read && <p className="text-sm text-muted-foreground">Connect read access to track replies.</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={connect} disabled={busy}>{address ? "Update / reconnect Gmail" : "Connect Gmail"}</Button>
        {address && (
          <>
            <Button variant="outline" onClick={() => call.mutate({ label: "Test email", url: "/api/gmail/test", method: "POST" })} disabled={busy}>Send test email to myself</Button>
            <Button variant="outline" onClick={() => call.mutate({ label: "Disconnect", url: "/api/gmail", method: "DELETE" })} disabled={busy}>Disconnect</Button>
          </>
        )}
      </div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </section>
  );
}

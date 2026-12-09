"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const READ = "https://www.googleapis.com/auth/gmail.readonly";

export function GmailPanel({ address, scopes, broken }: { address: string | null; scopes: string[]; broken: boolean }) {
  const router = useRouter();
  const [read, setRead] = useState(scopes.includes(READ));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const connect = () => {
    window.location.href = `/api/gmail/connect?scopes=${read ? "send,read" : "send"}`;
  };

  async function call(label: string, url: string, method: "POST" | "DELETE") {
    setBusy(true);
    setMsg(null);
    const res = await fetch(url, { method });
    const body = res.status === 204 ? {} : await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? `${label}: done${body.to ? ` (sent to ${body.to})` : ""}` : `${label} failed: ${body.error ?? res.status}`);
    if (method === "DELETE" && res.ok) router.refresh();
  }

  return (
    <section>
      <h2>Gmail</h2>
      {address && <p>Connected as <b>{address}</b>{broken && " — access was revoked, reconnect below"}</p>}
      <fieldset style={{ border: "1px solid #ccc", padding: 12 }}>
        <legend>Permissions</legend>
        <label><input type="checkbox" checked disabled /> Send emails (required)</label><br />
        <label><input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} /> Read replies (to track who answered)</label><br />
        <label style={{ color: "#888" }}><input type="checkbox" disabled /> Reply for me (later)</label>
      </fieldset>
      {!read && <p style={{ color: "#666" }}>Connect read access to track replies.</p>}
      <p>
        <button onClick={connect} disabled={busy}>{address ? "Update / reconnect Gmail" : "Connect Gmail"}</button>{" "}
        {address && (
          <>
            <button onClick={() => call("Test email", "/api/gmail/test", "POST")} disabled={busy}>Send test email to myself</button>{" "}
            <button onClick={() => call("Disconnect", "/api/gmail", "DELETE")} disabled={busy}>Disconnect</button>
          </>
        )}
      </p>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}

"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export default function Login() {
  const [error, setError] = useState<string | null>(null);

  // The server callback redirects here with ?error=auth&reason=<category>&ref=<requestId>; the real message is in logs/error.log under that ref.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("error") !== "auth") return;
    const ref = p.get("ref");
    setError(`Sign-in failed (${p.get("reason") ?? "unknown"}).${ref && /^[0-9a-f]{8}$/.test(ref) ? ` Reference ${ref}: see logs/error.log.` : ""}`);
  }, []);

  async function signIn() {
    setError(null);
    const next = new URLSearchParams(window.location.search).get("next") ?? "/dashboard";
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) setError(error.message);
  }

  return (
    <main className="mx-auto mt-24 max-w-sm space-y-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">MailPilot</h1>
      <p className="text-sm text-muted-foreground">Sign in to connect your Gmail and send personalised outreach.</p>
      <Button onClick={signIn} size="lg">Continue with Google</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </main>
  );
}

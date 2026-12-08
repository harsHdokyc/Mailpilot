"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function Login() {
  const [error, setError] = useState<string | null>(null);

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
    <main style={{ maxWidth: 360, margin: "80px auto", textAlign: "center" }}>
      <h1>MailPilot</h1>
      <p>Sign in to connect your Gmail and send personalised outreach.</p>
      <button onClick={signIn} style={{ padding: "10px 18px", fontSize: 16 }}>Continue with Google</button>
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
    </main>
  );
}

"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const REPLIES = [
  { who: "Priya · 12:31", text: "Yes, send me the demo link.", cls: "-rotate-[8deg] left-0 top-[70px] bg-nude" },
  { who: "Arjun · 11:48", text: "What would it cost for two outlets?", cls: "-rotate-2 left-10 top-[30px] bg-background" },
  { who: "Meera · 10:02", text: "Keep me posted in January.", cls: "rotate-[5deg] left-20 top-0 bg-card dark:bg-input" },
];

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
    <main className="grid min-h-screen lg:grid-cols-[1.25fr_1fr]">
      <section className="relative flex flex-col justify-between gap-10 overflow-hidden bg-foreground px-6 py-8 text-background dark:bg-card dark:text-foreground lg:px-16 lg:py-11">
        <span className="relative z-10 flex items-center gap-2.5 font-serif text-[26px] leading-none tracking-tight">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-6" aria-hidden><path d="M3 11.5 21 3l-5.5 18-4-7.5z" /><path d="M11.5 13.5 21 3" stroke="var(--signal)" /></svg>
          MailPilot
        </span>
        <h1 className="relative z-10 max-w-[760px] font-serif text-[clamp(52px,8vw,104px)] leading-[0.98] tracking-[-0.035em]">
          Write once.<br />Send <em className="text-signal">slowly.</em><br />Hear back.
        </h1>
        <p className="eyebrow relative z-10 max-w-[44ch] leading-relaxed">Cold email that sends like a person, from your own Gmail</p>
        <div className="pointer-events-none absolute -bottom-10 -right-[70px] h-[360px] w-[430px] max-lg:hidden" aria-hidden>
          {REPLIES.map((r) => (
            <div key={r.who} className={`absolute w-[340px] rounded-[4px] p-6 font-serif text-[22px] italic leading-[1.25] text-foreground shadow-[0_30px_50px_-20px_rgb(0_0_0/0.7)] dark:border dark:border-border ${r.cls}`}>
              <small className="eyebrow mb-2.5 block not-italic">{r.who}</small>
              {r.text}
            </div>
          ))}
        </div>
      </section>
      <section className="flex flex-col justify-center px-6 py-14 lg:px-[90px]">
        <span className="eyebrow">Sign in</span>
        <h2 className="mt-3.5 font-serif text-[clamp(40px,5vw,56px)] leading-[1.05] tracking-[-0.02em]">Welcome back.</h2>
        <p className="mt-3.5 max-w-[38ch] text-ink2">Use the Google account you send from. You choose what MailPilot can do with Gmail on the next screen.</p>
        <button type="button" onClick={signIn} className="mt-8 flex h-[58px] w-full items-center justify-center gap-3.5 rounded-full bg-foreground text-base font-medium text-background transition-opacity hover:opacity-90">
          <span className="grid size-[22px] place-items-center rounded-full bg-background text-[13px] font-semibold text-foreground" aria-hidden>G</span>
          Continue with Google
        </button>
        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        <p className="mt-5 font-mono text-xs text-ink3">By continuing you agree to the Terms and Privacy Policy.</p>
      </section>
    </main>
  );
}

"use client";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError("react.error", error, { digest: error.digest }); }, [error]);
  return (
    <main className="mx-auto mt-16 max-w-2xl space-y-4 px-5">
      <span className="eyebrow">Error</span>
      <h1 className="font-serif text-[clamp(40px,6vw,64px)] leading-none tracking-[-0.03em]">Something <em className="text-signal">went wrong.</em></h1>
      {/* In production Next hides the message and gives a digest; find it in logs/error.log. */}
      <p role="alert" className="break-words text-sm text-destructive">{error.message}</p>
      {error.digest && <p className="text-sm text-ink2">Reference: <code className="rounded bg-muted px-1 font-mono">{error.digest}</code> (search it in logs/error.log)</p>}
      <button type="button" onClick={reset} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background">Try again</button>
    </main>
  );
}

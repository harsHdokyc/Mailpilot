"use client";
import { useEffect } from "react";
import "./globals.css";
import { reportClientError } from "@/lib/report-client-error";

// Replaces the root layout, so it cannot use the app's providers; it only needs the Tailwind classes from globals.css.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError("react.global_error", error, { digest: error.digest }); }, [error]);
  return (
    <html lang="en">
      <body>
        <main className="mx-auto mt-16 max-w-xl space-y-3 px-4">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p role="alert" className="text-sm text-destructive">{error.message}</p>
          {error.digest && <p className="text-sm">Reference: <code className="rounded bg-muted px-1">{error.digest}</code> (search it in logs/error.log)</p>}
          <button onClick={reset} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground">Try again</button>
        </main>
      </body>
    </html>
  );
}

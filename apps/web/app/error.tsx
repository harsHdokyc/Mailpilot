"use client";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError("react.error", error, { digest: error.digest }); }, [error]);
  return (
    <main className="mx-auto mt-16 max-w-xl space-y-3 px-4">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      {/* In production Next hides the message and gives a digest; find it in logs/error.log. */}
      <p role="alert" className="text-sm text-destructive">{error.message}</p>
      {error.digest && <p className="text-sm">Reference: <code className="rounded bg-muted px-1">{error.digest}</code> (search it in logs/error.log)</p>}
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}

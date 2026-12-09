"use client";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError("react.error", error, { digest: error.digest }); }, [error]);
  return (
    <main style={{ maxWidth: 640, margin: "60px auto" }}>
      <h1>Something went wrong</h1>
      {/* In production Next hides the message and gives a digest; find it in logs/error.log. */}
      <p role="alert" style={{ color: "crimson" }}>{error.message}</p>
      {error.digest && <p>Reference: <code>{error.digest}</code> (search it in logs/error.log)</p>}
      <button onClick={reset}>Try again</button>
    </main>
  );
}

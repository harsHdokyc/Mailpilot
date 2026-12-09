"use client";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError("react.global_error", error, { digest: error.digest }); }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", margin: 24 }}>
        <h1>Something went wrong</h1>
        <p role="alert" style={{ color: "crimson" }}>{error.message}</p>
        {error.digest && <p>Reference: <code>{error.digest}</code> (search it in logs/error.log)</p>}
        <button onClick={reset}>Try again</button>
      </body>
    </html>
  );
}

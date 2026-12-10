/** Turn a server error body ({error|message|detail, reason, requestId}) into one readable line with the log reference. */
export function apiMessage(j: unknown, fallback: string): string {
  const b = (j ?? {}) as { detail?: string; message?: string; error?: string; reason?: string; requestId?: string };
  const base = b.detail ?? b.message ?? b.error ?? fallback;
  const tags = [b.reason && b.reason !== "unknown" ? b.reason : null, b.requestId ? `ref ${b.requestId}` : null].filter(Boolean);
  return tags.length ? `${base} (${tags.join(", ")})` : base;
}

// Browser side: send the real error to /api/log so it ends up in logs/error.log.
export function reportClientError(kind: string, e: unknown, extra: { digest?: string } = {}) {
  try {
    const err = e as { message?: unknown; stack?: unknown } | undefined;
    if (typeof err?.stack === "string" && /(chrome|moz|safari-web)-extension:\/\//.test(err.stack)) return; // browser extension noise, not our bug
    const body = JSON.stringify({
      kind, message: String(err?.message ?? e), stack: typeof err?.stack === "string" ? err.stack : undefined,
      url: window.location.pathname + window.location.search, ...extra,
    });
    if (!navigator.sendBeacon?.("/api/log", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/log", { method: "POST", body, keepalive: true });
    }
  } catch { /* never let reporting throw */ }
}

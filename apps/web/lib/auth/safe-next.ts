// Only allow same-site relative paths as post-login redirect targets (blocks open redirects).
// Browsers strip tabs/newlines and treat "\" like "/", so reject control chars and backslashes,
// then confirm the URL parser still resolves to our own origin.
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\x00-\x1f\\]/.test(next)) return fallback;
  try {
    return new URL(next, "http://x").origin === "http://x" ? next : fallback;
  } catch {
    return fallback;
  }
}

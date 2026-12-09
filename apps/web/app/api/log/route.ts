import { logger, withLog } from "@/lib/log";

export const runtime = "nodejs";

const log = logger("client");
let windowStart = 0;
let count = 0;

// Receives browser errors so they land in logs/error.log with the server ones. No auth: it only appends a capped log line.
export const POST = withLog("client-log", async (request: Request) => {
  const now = Date.now();
  if (now - windowStart > 60_000) { windowStart = now; count = 0; }
  if (++count > 30) return new Response(null, { status: 429 }); // shortcut: per-process limit, enough for local dev
  const raw = await request.text();
  if (raw.length > 8_000) return new Response(null, { status: 413 });
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
  log.error("browser.error", {
    kind: s(b.kind, 40), message: s(b.message, 1000), stack: s(b.stack, 4000), url: s(b.url, 300), digest: s(b.digest, 100),
  });
  return new Response(null, { status: 204 });
});

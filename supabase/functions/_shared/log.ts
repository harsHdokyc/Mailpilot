// Structured logging for Edge Functions. Plain TS, no imports (Deno). Supabase captures console output:
// Dashboard > Edge Functions > (function) > Logs, or MCP `query_logs`. Errors go to console.error so they are flagged as errors.
export type Log = (level: "info" | "warn" | "error", event: string, fields?: Record<string, unknown>) => void;

const SECRET_KEY = /token|secret|password|authorization|api[_-]?key|service[_-]?role|refresh|body|subject|snippet/i;
const mask = (s: string) =>
  s
    .replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, "[jwt]")
    .replace(/Bearer\s+[\w.~+/-]{10,}/gi, "Bearer [redacted]")
    .replace(/ya29\.[\w-]+/g, "[google-token]")
    .replace(/1\/\/[\w-]{20,}/g, "[google-refresh]")
    .replace(/\b([\w.+-])[\w.+-]*@([\w-]+(?:\.[\w-]+)+)/g, "$1***@$2");

function redact(v: unknown, depth = 0): unknown {
  if (typeof v === "string") return mask(v);
  if (v === null || typeof v !== "object" || depth > 5) return v;
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => redact(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) ? "[omitted]" : redact(x, depth + 1)]));
}

type E = { name?: string; message?: string; stack?: string; code?: unknown; status?: unknown; reason?: unknown; details?: unknown; hint?: unknown; cause?: unknown };

/** Short category for the real cause, so a log reader sees why without decoding a message. */
export function classify(e: unknown): string {
  const x = (e ?? {}) as E;
  const m = `${x.message ?? e} ${x.code ?? ""} ${x.status ?? ""}`;
  if (/invalid_grant/i.test(m)) return "gmail_token_revoked";
  if (/missing_env_/i.test(m)) return "config_missing";
  if (/\b429\b|rateLimit|quota/i.test(m)) return "rate_limited";
  if (/42883|42P01|does not exist|could not find the function/i.test(m)) return "db_missing_table_or_function";
  if (/42501|permission denied|row-level security/i.test(m)) return "db_permission_or_rls";
  if (/gmail_40[13]|token_40[01]|invalid_client|unauthorized_client/i.test(m)) return "google_auth";
  if (/gmail_5\d\d|token_5\d\d/i.test(m)) return "upstream_5xx";
  if (/fetch failed|ECONN|ENOTFOUND|network|timed? ?out/i.test(m)) return "network";
  return "unknown";
}

export function serializeError(e: unknown, depth = 0): Record<string, unknown> {
  if (!(e instanceof Error) && (typeof e !== "object" || e === null)) return { message: String(e) };
  const x = e as E;
  return {
    name: x.name, message: x.message, code: x.code, status: x.status, reason: x.reason, details: x.details, hint: x.hint,
    stack: typeof x.stack === "string" ? x.stack.split("\n").slice(0, 8).join("\n") : undefined,
    cause: x.cause !== undefined && depth < 3 ? serializeError(x.cause, depth + 1) : undefined,
  };
}

/** createLog("sender") -> log("error", "send.failed", { err, recipientId }). Pass the caught error as `err`. */
export function createLog(scope: string, runId: string = crypto.randomUUID().slice(0, 8)): Log {
  return (level, event, fields = {}) => {
    const { err, ...rest } = fields;
    const entry = redact({
      ts: new Date().toISOString(), level, scope, event, runId,
      ...(err !== undefined ? { reason: classify(err), err: serializeError(err) } : {}),
      ...rest,
    });
    (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(JSON.stringify(entry));
  };
}

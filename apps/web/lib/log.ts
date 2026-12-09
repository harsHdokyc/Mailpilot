// Server-side logging. One JSON object per line.
//   <repo>/logs/combined.log  every level
//   <repo>/logs/error.log     errors only (this is the file to open when something breaks)
// Also printed to the terminal. Files are skipped on Vercel (read-only disk) or with LOG_TO_FILE=0.
// Never logs secrets, message bodies/subjects, or full email addresses (see redact()).
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export type Level = "debug" | "info" | "warn" | "error";
const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const MAX_BYTES = 5 * 1024 * 1024; // one rotation: file -> file.1 (older .1 is overwritten)

// ---------- request context (requestId etc. attach to every line logged inside withContext) ----------
const als = new AsyncLocalStorage<Record<string, unknown>>();
export const withContext = <T>(ctx: Record<string, unknown>, fn: () => T): T => als.run({ ...als.getStore(), ...ctx }, fn);
/** Add fields (e.g. userId, campaignId) to the current request's context. No-op outside a request. */
export const addContext = (ctx: Record<string, unknown>) => { const s = als.getStore(); if (s) Object.assign(s, ctx); };
export const newRequestId = () => randomUUID().slice(0, 8);
export const currentRequestId = () => als.getStore()?.requestId as string | undefined;

// ---------- redaction ----------
const SECRET_KEY = /authorization|token|secret|password|passwd|api[-_]?key|apikey|cookie|credential|service[-_]?role|bearer|verifier/i;
const BODY_KEY = /^(body|subject|snippet|content|prompt|text|html|raw)$/i;
const VALUE_SECRETS = [/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, /sk-ant-[\w-]+/g, /Bearer\s+[\w.~+/=-]+/gi, /ya29\.[\w-]+/g, /1\/\/[\w-]{20,}/g];
const EMAIL = /([\w.+-])[\w.+-]*@([\w-]+(?:\.[\w-]+)+)/g;
const clip = (s: string, n = 2000) => (s.length > n ? `${s.slice(0, n)}…[+${s.length - n}]` : s);
const scrubString = (s: string) => {
  let o = s;
  for (const r of VALUE_SECRETS) o = o.replace(r, "[redacted]");
  return o.replace(EMAIL, "$1***@$2");
};

export function redact(v: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof v === "string") return clip(scrubString(v));
  if (v === null || typeof v !== "object") return typeof v === "function" ? "[function]" : typeof v === "bigint" ? String(v) : v;
  if (seen.has(v)) return "[circular]";
  seen.add(v);
  if (depth > 6) return "[depth]";
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => redact(x, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    out[k] = SECRET_KEY.test(k) ? "[redacted]" : BODY_KEY.test(k) && typeof val === "string" ? `[omitted ${val.length} chars]` : redact(val, depth + 1, seen);
  }
  return out;
}

// ---------- errors: keep the real reason, add a short category ----------
/** Short, safe category for an error: "db_permission_or_rls", "rate_limited", "network", ... ("unknown" if no rule matches). */
export function classify(e: unknown): string {
  const o = (e ?? {}) as Record<string, unknown>;
  const msg = String(o.message ?? e ?? "");
  const code = String(o.code ?? "");
  const status = Number(o.status ?? o.statusCode);
  const text = `${msg} ${code}`;
  if (/missing_env|missing env|is not set|required env/i.test(msg)) return "config_missing";
  if (/invalid_grant/.test(text)) return "gmail_token_revoked";
  if (code === "42501" || /row-level security|permission denied/i.test(msg)) return "db_permission_or_rls";
  if (code === "23505") return "db_unique_violation";
  if (code === "23503") return "db_foreign_key";
  if (code === "23514") return "db_check_violation";
  if (code === "42P01" || code === "PGRST205") return "db_missing_table";
  if (code === "42703") return "db_missing_column";
  if (code === "PGRST202" || /schema cache|could not find the function/i.test(msg)) return "db_missing_function";
  if (/credit balance|billing/i.test(msg)) return "anthropic_billing";
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|fetch failed/i.test(text)) return "network";
  if (Array.isArray(o.issues)) return "validation";
  if (status === 401) return "upstream_auth_failed";
  if (status === 403) return "upstream_forbidden";
  if (status === 404) return "upstream_not_found";
  if (status === 429) return "rate_limited";
  if (status === 503 || status === 529) return "upstream_overloaded";
  if (status >= 500) return "upstream_error";
  if (/abort|timeout|timed out/i.test(msg)) return "timeout";
  return "unknown";
}

const ERR_FIELDS = ["code", "status", "statusCode", "details", "hint", "reason", "type", "errno", "syscall", "address", "port", "request_id", "requestID", "error_description"] as const;

/** Error/PostgrestError/Anthropic APIError/zod/plain object -> plain JSON with message, stack, code, status, hint, cause chain. */
export function serializeError(e: unknown, depth = 0): Record<string, unknown> {
  if (e === null || typeof e !== "object") return { message: String(e) };
  const o = e as Record<string, any>;
  const out: Record<string, unknown> = { name: o.name ?? o.constructor?.name, message: typeof o.message === "string" ? o.message : undefined };
  for (const k of ERR_FIELDS) if (o[k] != null) out[k] = o[k];
  if (o.error && typeof o.error === "object") out.error = o.error; // Anthropic: { type, message }
  if (Array.isArray(o.issues)) out.issues = o.issues; // zod
  const rid = typeof o.headers?.get === "function" ? (o.headers.get("request-id") ?? o.headers.get("x-request-id")) : undefined;
  if (rid) out.upstreamRequestId = rid;
  if (typeof o.stack === "string") out.stack = o.stack.split("\n").slice(0, 12).join("\n");
  if (o.cause != null && depth < 3) out.cause = serializeError(o.cause, depth + 1);
  return out;
}

// ---------- output ----------
export function logDir(): string {
  if (process.env.LOG_DIR) return resolve(process.env.LOG_DIR);
  let d = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(d, "pnpm-workspace.yaml"))) return join(d, "logs");
    const p = dirname(d);
    if (p === d) break;
    d = p;
  }
  return join(process.cwd(), "logs");
}
const fileEnabled = () => (process.env.LOG_TO_FILE ? process.env.LOG_TO_FILE === "1" : !process.env.VERCEL);
export const exposeErrors = () => process.env.NODE_ENV !== "production" || process.env.LOG_EXPOSE_ERRORS === "1";

let warned = false;
function append(file: string, line: string) {
  try { if (statSync(file).size > MAX_BYTES) renameSync(file, `${file}.1`); } catch { /* missing file is fine */ }
  appendFileSync(file, `${line}\n`);
}
function writeFiles(level: Level, line: string) {
  try {
    const dir = logDir();
    mkdirSync(dir, { recursive: true });
    append(join(dir, "combined.log"), line);
    if (level === "error") append(join(dir, "error.log"), line);
  } catch (e) {
    if (!warned) { warned = true; console.error("[log] cannot write log files:", e instanceof Error ? e.message : e); }
  }
}

const COLOR: Record<Level, string> = { debug: "\x1b[90m", info: "\x1b[36m", warn: "\x1b[33m", error: "\x1b[31m" };
function pretty(e: Record<string, any>): string {
  const tty = process.stdout?.isTTY;
  const c = (s: string, col: string) => (tty ? `${col}${s}\x1b[0m` : s);
  const { ts, level, scope, event, requestId, reason, err, ...rest } = e;
  let s = `${String(ts).slice(11, 23)} ${c(String(level).toUpperCase().padEnd(5), COLOR[level as Level])} [${scope}] ${event}`;
  if (reason && reason !== "unknown") s += ` (${reason})`;
  if (err?.message) s += `: ${String(err.message).split("\n")[0]}`;
  if (requestId) s += ` req=${requestId}`;
  if (Object.keys(rest).length) s += `\n    ${JSON.stringify(rest)}`;
  if (level === "error" && err?.stack) s += `\n${String(err.stack).split("\n").slice(1, 6).join("\n")}`;
  return s;
}

function emit(level: Level, scope: string, event: string, fields: Record<string, unknown> = {}) {
  const min = RANK[process.env.LOG_LEVEL as Level] ?? RANK.debug;
  if (RANK[level] < min) return;
  const { err, ...rest } = fields;
  const entry = {
    ts: new Date().toISOString(), level, scope, event, ...als.getStore(),
    ...(err !== undefined ? { reason: classify(err), err: serializeError(err) } : {}),
    ...rest,
  };
  const safe = redact(entry) as Record<string, unknown>;
  (level === "debug" ? console.log : console[level])(pretty(safe));
  if (fileEnabled()) writeFiles(level, JSON.stringify(safe));
}

export type Logger = Record<Level, (event: string, fields?: Record<string, unknown>) => void>;
/** logger("chat").error("chat.failed", { err, campaignId }). Pass the caught error as `err`: it is expanded, redacted and classified. */
export const logger = (scope: string): Logger => ({
  debug: (e, f) => emit("debug", scope, e, f),
  info: (e, f) => emit("info", scope, e, f),
  warn: (e, f) => emit("warn", scope, e, f),
  error: (e, f) => emit("error", scope, e, f),
});
export const log = logger("app");

// ---------- route helpers ----------
/** Logs the real error and returns a JSON error response with `error` (stable code), `reason` (category) and `requestId`; `detail` (real message) in dev. */
export function errorResponse(scope: string, event: string, e: unknown, o: { status?: number; code?: string; fields?: Record<string, unknown> } = {}) {
  logger(scope).error(event, { err: e, ...o.fields });
  const body: Record<string, unknown> = { error: o.code ?? "internal_error", reason: classify(e), requestId: als.getStore()?.requestId };
  if (exposeErrors()) body.detail = redact(String((e as { message?: unknown })?.message ?? e));
  return Response.json(body, { status: o.status ?? 500 });
}

/** Wrap a route handler: request id, timing, one line per request, unhandled errors logged with stack and answered with a useful JSON body. */
export function withLog<R extends Request, A extends unknown[]>(scope: string, handler: (req: R, ...rest: A) => Promise<Response>) {
  return async (req: R, ...rest: A): Promise<Response> => {
    const requestId = req.headers.get("x-request-id") ?? newRequestId();
    const url = new URL(req.url);
    const t0 = Date.now();
    return withContext({ requestId }, async () => {
      const l = logger(scope);
      try {
        const res = await handler(req, ...rest);
        const status = res.status;
        l[status >= 500 ? "error" : status >= 400 ? "warn" : "info"]("request", { method: req.method, path: url.pathname, status, ms: Date.now() - t0 });
        try { res.headers.set("x-request-id", requestId); } catch { /* immutable headers */ }
        return res;
      } catch (e) {
        return errorResponse(scope, "unhandled", e, { fields: { method: req.method, path: url.pathname, ms: Date.now() - t0 } });
      }
    });
  };
}

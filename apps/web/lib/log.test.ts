import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classify, errorResponse, logger, redact, serializeError, withLog } from "./log";

describe("redact", () => {
  it("hides secret keys, JWTs, bearer tokens, bodies and full email addresses", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abcdefghijk";
    const out = redact({
      authorization: "Bearer abc.def", refresh_token: "1//0gXXXXXXXXXXXXXXXXXXXX", note: `key ${jwt} for sam.k@example.com`,
      subject: "Hello there", body: "long text", campaignId: "c1",
    }) as Record<string, string>;
    expect(out.authorization).toBe("[redacted]");
    expect(out.refresh_token).toBe("[redacted]");
    expect(out.note).not.toContain("eyJ");
    expect(out.note).toContain("s***@example.com");
    expect(out.subject).toBe("[omitted 11 chars]");
    expect(out.body).toBe("[omitted 9 chars]");
    expect(out.campaignId).toBe("c1");
  });
  it("survives circular references", () => {
    const a: Record<string, unknown> = { n: 1 };
    a.self = a;
    expect((redact(a) as Record<string, unknown>).self).toBe("[circular]");
  });
});

describe("serializeError", () => {
  it("keeps Postgres details from a plain Supabase error object", () => {
    const e = { message: 'new row violates row-level security policy for table "recipients"', code: "42501", details: null, hint: "check policy" };
    const s = serializeError(e);
    expect(s).toMatchObject({ message: e.message, code: "42501", hint: "check policy" });
    expect(classify(e)).toBe("db_permission_or_rls");
  });
  it("keeps status, nested provider error, upstream request id and the cause chain", () => {
    const api = Object.assign(new Error("429 rate limit"), { status: 429, error: { type: "rate_limit_error", message: "slow down" }, headers: new Headers({ "request-id": "req_123" }) });
    const outer = new Error("generation failed", { cause: api });
    const s = serializeError(outer) as { stack: string; cause: Record<string, unknown> };
    expect(s.stack).toContain("generation failed");
    expect(s.cause).toMatchObject({ status: 429, error: { type: "rate_limit_error" }, upstreamRequestId: "req_123" });
    expect(classify(api)).toBe("rate_limited");
  });
});

describe("classify", () => {
  it.each([
    [new Error("missing_env_GOOGLE_CLIENT_ID"), "config_missing"],
    [new Error("invalid_grant"), "gmail_token_revoked"],
    [{ message: "x", code: "23505" }, "db_unique_violation"],
    [{ message: "Could not find the function public.bump_usage in the schema cache" }, "db_missing_function"],
    [Object.assign(new Error("fetch failed"), { cause: { code: "ECONNREFUSED" } }), "network"],
    [{ message: "Your credit balance is too low", status: 400 }, "anthropic_billing"],
    [{ message: "boom", status: 529 }, "upstream_overloaded"],
    [new Error("something odd"), "unknown"],
  ])("%j -> %s", (e, expected) => expect(classify(e)).toBe(expected));
});

describe("files and withLog", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "mp-log-"));
    process.env.LOG_DIR = dir;
    process.env.LOG_TO_FILE = "1";
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.LOG_DIR;
    delete process.env.LOG_TO_FILE;
  });
  const lines = (f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

  it("info goes to combined.log only; errors go to both and carry the real reason", () => {
    const l = logger("test");
    l.info("hello", { campaignId: "c1" });
    l.error("db.failed", { err: { message: "relation does not exist", code: "42P01" }, campaignId: "c1" });
    expect(lines("combined.log").map((x) => x.event)).toEqual(["hello", "db.failed"]);
    const errs = lines("error.log");
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatchObject({ level: "error", scope: "test", reason: "db_missing_table", err: { message: "relation does not exist", code: "42P01" }, campaignId: "c1" });
  });

  it("withLog: unhandled throw -> 500 JSON with requestId, reason and detail; stack in error.log", async () => {
    const handler = withLog("route", async (_req: Request) => { throw new Error("Anthropic API key is not set"); });
    const res = await handler(new Request("http://localhost/api/x", { method: "POST" }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toMatchObject({ error: "internal_error", reason: "config_missing", detail: "Anthropic API key is not set" });
    expect(body.requestId).toMatch(/^[0-9a-f]{8}$/);
    const e = lines("error.log")[0];
    expect(e).toMatchObject({ event: "unhandled", requestId: body.requestId, path: "/api/x", method: "POST" });
    expect(e.err.stack).toContain("Anthropic API key is not set");
  });

  it("withLog: normal response is logged once with status and a request id header; 4xx is a warning, not an error", async () => {
    const ok = await withLog("route", async (_r: Request) => Response.json({ ok: true }))(new Request("http://localhost/api/ok"));
    expect(ok.headers.get("x-request-id")).toMatch(/^[0-9a-f]{8}$/);
    await withLog("route", async (_r: Request) => Response.json({ error: "bad_request" }, { status: 400 }))(new Request("http://localhost/api/bad"));
    const all = lines("combined.log");
    expect(all.map((x) => [x.level, x.status])).toEqual([["info", 200], ["warn", 400]]);
    expect(lines("error.log")).toHaveLength(0);
  });

  it("errorResponse inside withLog reuses the request id and logs the cause", async () => {
    const res = await withLog("route", async (_r: Request) => errorResponse("route", "generation.failed", Object.assign(new Error("overloaded"), { status: 529 }), { code: "generation_failed", status: 502 }))(
      new Request("http://localhost/api/g"),
    );
    const body = await res.json();
    expect(res.status).toBe(502);
    expect(body).toMatchObject({ error: "generation_failed", reason: "upstream_overloaded", detail: "overloaded" });
    expect(lines("error.log")[0]).toMatchObject({ event: "generation.failed", requestId: body.requestId, reason: "upstream_overloaded" });
  });
});

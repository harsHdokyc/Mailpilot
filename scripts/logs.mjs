// Pretty-print logs/combined.log or logs/error.log.
//   pnpm logs                     last 50 lines of combined.log
//   pnpm logs:errors              last 50 lines of error.log
//   pnpm logs -- --ref ab12cd34   every line for one request id (the full story behind an error)
//   pnpm logs -- -n 200 --follow  show more / keep watching
import { existsSync, readFileSync, statSync, watchFile } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.env.LOG_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "..", "logs");
const a = process.argv.slice(2);
const flag = (n) => a.includes(n);
const val = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : undefined);
const file = join(dir, flag("--errors") ? "error.log" : "combined.log");
const n = Number(val("-n") ?? 50);
const ref = val("--ref");

const COL = { debug: "\x1b[90m", info: "\x1b[36m", warn: "\x1b[33m", error: "\x1b[31m" };
function fmt(line) {
  let e;
  try { e = JSON.parse(line); } catch { return line; }
  const { ts, level, scope, event, requestId, reason, err, ...rest } = e;
  let s = `${String(ts).slice(0, 19).replace("T", " ")} ${COL[level] ?? ""}${String(level).toUpperCase().padEnd(5)}\x1b[0m [${scope}] ${event}`;
  if (reason && reason !== "unknown") s += ` (${reason})`;
  if (err?.message) s += `: ${err.message.split("\n")[0]}`;
  if (requestId) s += `  req=${requestId}`;
  const extra = { ...rest, ...(err ? { code: err.code, status: err.status, hint: err.hint, details: err.details, cause: err.cause } : {}) };
  for (const k of Object.keys(extra)) if (extra[k] === undefined) delete extra[k];
  if (Object.keys(extra).length) s += `\n    ${JSON.stringify(extra)}`;
  if (level === "error" && err?.stack) s += `\n${err.stack.split("\n").slice(1, 6).join("\n")}`;
  return s;
}
const keep = (l) => l.trim() && (!ref || l.includes(ref));

if (!existsSync(file)) {
  console.log(`No log file yet at ${file}. Start the app (pnpm dev) and use it; lines appear here.`);
  process.exit(0);
}
const lines = readFileSync(file, "utf8").split("\n").filter(keep);
console.log(`${file}  (${lines.length} matching lines, showing last ${Math.min(n, lines.length)})\n`);
for (const l of lines.slice(-n)) console.log(fmt(l));

if (flag("--follow")) {
  let pos = statSync(file).size;
  watchFile(file, { interval: 500 }, (cur) => {
    if (cur.size < pos) pos = 0; // rotated
    if (cur.size === pos) return;
    const chunk = readFileSync(file).subarray(pos).toString("utf8");
    pos = cur.size;
    for (const l of chunk.split("\n").filter(keep)) console.log(fmt(l));
  });
}

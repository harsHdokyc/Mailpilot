// Node-only half of instrumentation.ts (kept separate so the Edge bundle never sees node:fs / node:crypto).
import { log, logDir } from "./lib/log";

export function registerNode() {
  process.on("unhandledRejection", (reason) => log.error("unhandled_rejection", { err: reason }));
  process.on("uncaughtException", (e) => log.error("uncaught_exception", { err: e }));
  log.info("server.start", { node: process.version, logDir: logDir() });
}

export function requestError(err: unknown, request: { path: string; method: string }, context: { routeType: string; routePath: string }) {
  log.error("request.error", { err, path: request.path, method: request.method, routeType: context.routeType, routePath: context.routePath });
}

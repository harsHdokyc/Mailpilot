// Next loads this once at server start. Catches what route handlers don't: crashes outside requests and render errors.
// The Node-only code lives in instrumentation-node.ts and is imported only inside the nodejs branch.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("./instrumentation-node")).registerNode();
}

export async function onRequestError(
  err: unknown,
  request: { path: string; method: string },
  context: { routeType: string; routePath: string },
) {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("./instrumentation-node")).requestError(err, request, context);
}

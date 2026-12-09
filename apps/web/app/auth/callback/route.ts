import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth/safe-next";
import { classify, currentRequestId, logger, withLog } from "@/lib/log";

const log = logger("auth.callback");

export const GET = withLog("auth.callback", async (request: NextRequest) => {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  // Supabase/Google can send the failure here instead of a code (e.g. access_denied, redirect_uri_mismatch, provider not enabled)
  const providerError = searchParams.get("error_description") ?? searchParams.get("error");
  let reason = providerError ? "provider_error" : "no_code";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeNext(searchParams.get("next")), origin));
    const c = classify(error);
    reason = c === "unknown" ? "exchange_failed" : c;
    log.error("exchange.failed", { err: error }); // real message, e.g. "Database error saving new user" = migration 0004 missing
  } else {
    log.warn("no_code", { providerError, errorCode: searchParams.get("error_code") });
  }
  return NextResponse.redirect(new URL(`/login?error=auth&reason=${reason}&ref=${currentRequestId() ?? ""}`, origin));
});

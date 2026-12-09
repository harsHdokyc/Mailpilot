import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEnv } from "@/lib/env";
import { verifyState } from "@/lib/gmail/state";
import { exchangeCode, fetchGoogleEmail } from "@/lib/gmail/oauth";
import { GMAIL_SCOPE, gmailScopesOnly } from "@/lib/gmail/scopes";
import { addContext, currentRequestId, logger, withLog } from "@/lib/log";
import { revoke } from "@gmail";

const log = logger("gmail.callback");

export const GET = withLog("gmail.callback", async (request: NextRequest) => {
  const { searchParams, origin } = request.nextUrl;
  // ref = request id, shown on the Settings page so the failure can be found in logs/error.log
  const back = (flag: string) => NextResponse.redirect(new URL(`/settings?gmail=${flag}&ref=${currentRequestId() ?? ""}`, origin));

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/settings", origin));
  addContext({ userId: user.id });

  if (searchParams.get("error")) {
    log.warn("google.denied", { googleError: searchParams.get("error") }); // e.g. access_denied
    return back("denied");
  }
  const code = searchParams.get("code");
  // state must be ours, fresh, and belong to the user who is logged in right now
  const stateUser = verifyState(searchParams.get("state"), requireEnv("OAUTH_STATE_SECRET"));
  if (!code || stateUser !== user.id) {
    log.warn("state.invalid", { hasCode: !!code, hasState: !!searchParams.get("state"), stateValid: !!stateUser, sameUser: stateUser === user.id });
    return back("badstate");
  }

  const admin = createAdminClient();
  let newToken: string | undefined;
  let step = "exchange_code";
  try {
    const tokens = await exchangeCode(code);
    newToken = tokens.refresh_token;
    const granted = tokens.scope.split(" ");
    if (!newToken) { log.warn("google.no_refresh_token", { granted }); return back("norefresh"); }
    if (!granted.includes(GMAIL_SCOPE.send)) { log.warn("google.send_scope_missing", { granted }); throw new Error("nosend"); } // user unticked the box

    step = "fetch_email";
    const address = await fetchGoogleEmail(tokens.access_token);
    step = "save_token";
    const { data: oldToken } = await admin.rpc("get_gmail_token", { p_user: user.id });
    const { error } = await admin.rpc("save_gmail_token", {
      p_user: user.id,
      p_address: address,
      p_scopes: gmailScopesOnly(granted),
      p_token: newToken,
    });
    if (error) throw new Error(`save_failed: ${error.message}`, { cause: error });
    // a re-connect leaves the previous refresh token valid at Google: revoke it (best effort)
    if (typeof oldToken === "string" && oldToken !== newToken) await revoke(oldToken).catch((e) => log.warn("revoke_old.failed", { err: e }));
    log.info("connected", { scopes: gmailScopesOnly(granted) });
    return back("connected");
  } catch (e) {
    // do not leave a live grant at Google that we did not store
    if (newToken) await revoke(newToken).catch((r) => log.warn("revoke_new.failed", { err: r }));
    if (e instanceof Error && e.message === "nosend") return back("nosend");
    log.error("connect.failed", { err: e, step }); // real reason (e.g. google_token_400: redirect_uri_mismatch) goes to error.log; tokens are redacted
    return back("error");
  }
});

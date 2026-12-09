import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEnv } from "@/lib/env";
import { verifyState } from "@/lib/gmail/state";
import { exchangeCode, fetchGoogleEmail } from "@/lib/gmail/oauth";
import { GMAIL_SCOPE, gmailScopesOnly } from "@/lib/gmail/scopes";
import { revoke } from "@gmail";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const back = (flag: string) => NextResponse.redirect(new URL(`/settings?gmail=${flag}`, origin));

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/settings", origin));

  if (searchParams.get("error")) return back("denied");
  const code = searchParams.get("code");
  // state must be ours, fresh, and belong to the user who is logged in right now
  if (!code || verifyState(searchParams.get("state"), requireEnv("OAUTH_STATE_SECRET")) !== user.id) {
    return back("badstate");
  }

  const admin = createAdminClient();
  let newToken: string | undefined;
  try {
    const tokens = await exchangeCode(code);
    newToken = tokens.refresh_token;
    const granted = tokens.scope.split(" ");
    if (!newToken) return back("norefresh");
    if (!granted.includes(GMAIL_SCOPE.send)) throw new Error("nosend"); // user unticked the box

    const address = await fetchGoogleEmail(tokens.access_token);
    const { data: oldToken } = await admin.rpc("get_gmail_token", { p_user: user.id });
    const { error } = await admin.rpc("save_gmail_token", {
      p_user: user.id,
      p_address: address,
      p_scopes: gmailScopesOnly(granted),
      p_token: newToken,
    });
    if (error) throw new Error("save_failed");
    // a re-connect leaves the previous refresh token valid at Google: revoke it (best effort)
    if (typeof oldToken === "string" && oldToken !== newToken) await revoke(oldToken).catch(() => {});
    return back("connected");
  } catch (e) {
    // do not leave a live grant at Google that we did not store
    if (newToken) await revoke(newToken).catch(() => {});
    return back(e instanceof Error && e.message === "nosend" ? "nosend" : "error"); // never log tokens or codes
  }
}

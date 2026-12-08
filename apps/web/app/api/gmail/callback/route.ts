import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEnv } from "@/lib/env";
import { verifyState } from "@/lib/gmail/state";
import { exchangeCode, fetchGoogleEmail } from "@/lib/gmail/oauth";
import { GMAIL_SCOPE, gmailScopesOnly } from "@/lib/gmail/scopes";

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

  try {
    const tokens = await exchangeCode(code);
    const granted = tokens.scope.split(" ");
    if (!granted.includes(GMAIL_SCOPE.send)) return back("nosend"); // user unticked the box
    if (!tokens.refresh_token) return back("norefresh");

    const address = await fetchGoogleEmail(tokens.access_token);
    const { error } = await createAdminClient().rpc("save_gmail_token", {
      p_user: user.id,
      p_address: address,
      p_scopes: gmailScopesOnly(granted),
      p_token: tokens.refresh_token,
    });
    if (error) throw new Error("save_failed");
    return back("connected");
  } catch {
    return back("error"); // never log tokens or codes
  }
}

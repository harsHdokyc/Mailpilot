import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireEnv } from "@/lib/env";
import { oauthScopes, parseScopeKeys } from "@/lib/gmail/scopes";
import { signState } from "@/lib/gmail/state";
import { buildAuthUrl } from "@/lib/gmail/oauth";

// GET /api/gmail/connect?scopes=send,read
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/settings", request.nextUrl.origin));

  const scopes = oauthScopes(parseScopeKeys(request.nextUrl.searchParams.get("scopes")));
  const state = signState(user.id, requireEnv("OAUTH_STATE_SECRET"));
  return NextResponse.redirect(buildAuthUrl(scopes, state));
}

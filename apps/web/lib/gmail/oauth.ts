// Google OAuth for Gmail, plain fetch. Separate from Supabase login on purpose (PRD: Gmail integration).
import { requireEnv } from "../env";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export const redirectUri = () => `${requireEnv("APP_URL")}/api/gmail/callback`;

export function buildAuthUrl(scopes: string[], state: string): string {
  const q = new URLSearchParams({
    client_id: requireEnv("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: scopes.join(" "),
    access_type: "offline", // gives a refresh token
    prompt: "consent", // forces the refresh token even on re-connect
    include_granted_scopes: "true", // incremental authorization (add read later)
    state,
  });
  return `${AUTH_URL}?${q}`;
}

export type GoogleTokens = { access_token: string; refresh_token?: string; scope: string };

export async function exchangeCode(code: string): Promise<GoogleTokens> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: requireEnv("GOOGLE_CLIENT_ID"),
      client_secret: requireEnv("GOOGLE_CLIENT_SECRET"),
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    // Google says why (redirect_uri_mismatch, invalid_client, invalid_grant ...): keep it so the log has the real reason
    const g = (await res.json().catch(() => ({}))) as { error?: string; error_description?: string };
    throw Object.assign(new Error(`google_token_${res.status}: ${g.error ?? "unknown"}${g.error_description ? ` (${g.error_description})` : ""}`), {
      status: res.status, error_description: g.error_description, redirectUriSent: redirectUri(),
    });
  }
  return res.json();
}

export async function fetchGoogleEmail(accessToken: string): Promise<string> {
  const res = await fetch(USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw Object.assign(new Error(`google_userinfo_${res.status}`), { status: res.status });
  const { email } = await res.json();
  if (typeof email !== "string") throw new Error("google_no_email");
  return email;
}

// Only Cron (service role) may trigger a run. Plain TS, no imports (Deno).
// Supabase now gives functions a new-style SUPABASE_SERVICE_ROLE_KEY ("sb_secret_...") while Vault/pg_net still sends the legacy
// service_role JWT, so an exact string match never succeeds. The functions are deployed with verify_jwt=true: the platform checks the
// JWT signature before our code runs, which makes the `role` claim trustworthy. NEVER deploy these functions with verify_jwt=false.
// The anon key (role "anon") and user tokens (role "authenticated") are refused.
export function isServiceCaller(authorization: string | null, envKey: string | undefined): boolean {
  const token = (authorization ?? "").replace(/^Bearer /, "");
  if (!token) return false;
  if (envKey && token === envKey) return true;
  const payload = token.split(".")[1];
  if (!payload) return false;
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return json?.role === "service_role";
  } catch {
    return false;
  }
}

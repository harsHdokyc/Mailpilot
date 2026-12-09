import "server-only"; // build fails if a client component imports the service-role client
// SERVER ONLY. Service role bypasses RLS: use it just for the Vault/queue RPCs. Never import in client code.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";
import { requireEnv } from "../env";

export const createAdminClient = () =>
  createClient(SUPABASE_URL, requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

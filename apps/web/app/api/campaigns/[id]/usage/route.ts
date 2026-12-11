import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../../lib/supabase/server";
import { createAdminClient } from "../../../../../lib/supabase/admin";
import { MAX_REGEN_PER_DAY } from "../../../../../lib/agent/graph";

export const runtime = "nodejs";

// Rewrites used today for one campaign. campaign_usage is RLS-locked (no policies), so the read uses the admin client
// after the user-scoped client proves ownership. `day` is the database's current_date (UTC); kind "regen" is what bump_usage counts.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: own } = await supabase.from("campaigns").select("id").eq("id", id).maybeSingle();
  if (!own) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { data } = await createAdminClient().from("campaign_usage").select("count").eq("campaign_id", id).eq("kind", "regen").eq("day", new Date().toISOString().slice(0, 10)).maybeSingle();
  return NextResponse.json({ used: data?.count ?? 0, max: MAX_REGEN_PER_DAY });
}

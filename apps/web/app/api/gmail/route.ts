import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revoke } from "@gmail";

// DELETE /api/gmail: revoke at Google, then delete the Vault secret and the connection row.
export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: token } = await admin.rpc("get_gmail_token", { p_user: user.id });
  if (typeof token === "string") {
    try { await revoke(token); } catch {} // already revoked is fine; we still delete our copy
  }
  const { error } = await admin.rpc("delete_gmail_connection", { p_user: user.id });
  if (error) return NextResponse.json({ error: "delete_failed" }, { status: 500 });
  return new NextResponse(null, { status: 204 });
}

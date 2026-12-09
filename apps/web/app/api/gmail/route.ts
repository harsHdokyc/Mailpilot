import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { addContext, errorResponse, logger, withLog } from "@/lib/log";
import { revoke } from "@gmail";

const log = logger("gmail.disconnect");

// DELETE /api/gmail: revoke at Google, then delete the Vault secret and the connection row.
export const DELETE = withLog("gmail.disconnect", async (_req: Request) => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  addContext({ userId: user.id });

  const admin = createAdminClient();
  const { data: token } = await admin.rpc("get_gmail_token", { p_user: user.id });
  if (typeof token === "string") {
    try { await revoke(token); } catch (e) { log.warn("revoke.failed", { err: e }); } // already revoked is fine; we still delete our copy
  }
  const { error } = await admin.rpc("delete_gmail_connection", { p_user: user.id });
  if (error) return errorResponse("gmail.disconnect", "delete.failed", error, { code: "delete_failed" });
  return new NextResponse(null, { status: 204 });
});

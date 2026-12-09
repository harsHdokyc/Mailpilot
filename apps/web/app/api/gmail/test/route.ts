import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEnv } from "@/lib/env";
import { addContext, errorResponse, logger, withLog } from "@/lib/log";
import { refreshAccessToken, sendMessage } from "@gmail";

const log = logger("gmail.test");

// POST /api/gmail/test: debug button, sends one email from the user's Gmail to the same address.
export const POST = withLog("gmail.test", async (_req: Request) => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  addContext({ userId: user.id });

  const { data: conn, error: connErr } = await supabase.from("gmail_connections").select("gmail_address").maybeSingle();
  if (connErr) return errorResponse("gmail.test", "connection.load_failed", connErr, { code: "db_error" });
  if (!conn) return NextResponse.json({ error: "not_connected" }, { status: 400 });

  const admin = createAdminClient();
  const { data: refreshToken, error: tokenErr } = await admin.rpc("get_gmail_token", { p_user: user.id });
  if (tokenErr) return errorResponse("gmail.test", "token.load_failed", tokenErr, { code: "db_error" });
  if (typeof refreshToken !== "string") {
    log.warn("token.missing", {}); // connection row exists but the Vault secret does not
    return NextResponse.json({ error: "not_connected" }, { status: 400 });
  }

  try {
    const accessToken = await refreshAccessToken(refreshToken, requireEnv("GOOGLE_CLIENT_ID"), requireEnv("GOOGLE_CLIENT_SECRET"));
    await sendMessage(accessToken, {
      from: conn.gmail_address,
      to: conn.gmail_address,
      subject: "MailPilot test email",
      body: "If you can read this, MailPilot can send from your Gmail.\n\nIf this isn't relevant, ignore it: it was sent only to you.",
    });
    return NextResponse.json({ ok: true, to: conn.gmail_address });
  } catch (e) {
    if (e instanceof Error && e.message === "invalid_grant") {
      log.warn("token.revoked", { err: e });
      await admin.from("gmail_connections").update({ status: "broken" }).eq("user_id", user.id);
      return NextResponse.json({ error: "reconnect_needed" }, { status: 409 });
    }
    return errorResponse("gmail.test", "send.failed", e, { code: "send_failed", status: 502 }); // e.g. gmail_403 / google_token_400 / Missing env var
  }
});

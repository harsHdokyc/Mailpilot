import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireEnv } from "@/lib/env";
import { refreshAccessToken, sendMessage } from "@gmail";

// POST /api/gmail/test: debug button, sends one email from the user's Gmail to the same address.
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: conn } = await supabase.from("gmail_connections").select("gmail_address").maybeSingle();
  if (!conn) return NextResponse.json({ error: "not_connected" }, { status: 400 });

  const admin = createAdminClient();
  const { data: refreshToken } = await admin.rpc("get_gmail_token", { p_user: user.id });
  if (typeof refreshToken !== "string") return NextResponse.json({ error: "not_connected" }, { status: 400 });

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
      await admin.from("gmail_connections").update({ status: "broken" }).eq("user_id", user.id);
      return NextResponse.json({ error: "reconnect_needed" }, { status: 409 });
    }
    return NextResponse.json({ error: "send_failed" }, { status: 502 });
  }
}

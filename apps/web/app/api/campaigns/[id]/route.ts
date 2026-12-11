import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { getCheckpointer } from "../../../../lib/agent/checkpointer";
import { logger } from "../../../../lib/log";

export const runtime = "nodejs";
const log = logger("campaigns");

// Permanently deletes one campaign. The user-scoped client enforces ownership (RLS), and the row delete cascades to the campaign's recipients,
// chat messages and message records. send_log rows stay (their recipient link is cleared) so today's send count stays true. Emails still queued
// for this campaign become no-ops: the sender acks a job whose recipient is gone. The chat memory (langgraph checkpoints) is not covered by the
// cascade, so it is removed explicitly, best effort.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: own } = await supabase.from("campaigns").select("id").eq("id", id).maybeSingle();
  if (!own) return NextResponse.json({ error: "not found" }, { status: 404 });

  const { error } = await supabase.from("campaigns").delete().eq("id", id);
  if (error) {
    log.error("campaign.delete_failed", { err: error, campaignId: id, userId: user.id });
    return NextResponse.json({ error: "Could not delete the campaign. Nothing was changed." }, { status: 500 });
  }
  try {
    await (await getCheckpointer() as unknown as { deleteThread(id: string): Promise<void> }).deleteThread(id);
  } catch (err) {
    log.warn("campaign.checkpoint_cleanup_failed", { err, campaignId: id }); // the campaign is gone; only orphaned chat memory remains
  }
  log.info("campaign.deleted", { campaignId: id, userId: user.id });
  return NextResponse.json({ ok: true });
}

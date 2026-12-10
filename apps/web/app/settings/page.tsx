import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { GmailPanel } from "./gmail-panel";

export const dynamic = "force-dynamic";

const FLASH: Record<string, string> = {
  connected: "Gmail connected.",
  denied: "Google access was cancelled.",
  badstate: "The connect link expired or was invalid. Try again.",
  nosend: "Sending permission is required. Tick it and try again.",
  norefresh: "Google did not return a refresh token. Remove MailPilot at myaccount.google.com/permissions and retry.",
  error: "Could not connect Gmail. Try again.",
};

export default async function Settings({ searchParams }: { searchParams: Promise<{ gmail?: string; ref?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/settings");

  const { gmail, ref } = await searchParams;
  const { data: conn } = await supabase
    .from("gmail_connections")
    .select("gmail_address, scopes, status")
    .maybeSingle();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">← Dashboard</Link>
      <h1 className="mt-2 mb-4 text-2xl font-semibold">Settings</h1>
      {gmail && FLASH[gmail] && (
        <p role="status" className="mb-4 rounded-md border p-3 text-sm">{FLASH[gmail]}{gmail === "error" && ref && /^[0-9a-f]{8}$/.test(ref) ? ` Reference: ${ref} (find it in logs/error.log).` : ""}</p>
      )}
      <GmailPanel
        address={conn?.gmail_address ?? null}
        scopes={conn?.scopes ?? []}
        broken={conn?.status === "broken"}
      />
    </main>
  );
}

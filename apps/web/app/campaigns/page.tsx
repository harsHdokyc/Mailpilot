import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function createCampaign(formData: FormData) {
  "use server";
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase
    .from("campaigns")
    .insert({ name, user_id: user.id, status: "draft" })
    .select("id")
    .single();
  if (error || !data) throw new Error("Could not create campaign");
  redirect(`/campaigns/${data.id}`);
}

export default async function Campaigns() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: campaigns, error } = await supabase
    .from("campaigns")
    .select("id,name,status,created_at")
    .order("created_at", { ascending: false });

  return (
    <main style={{ maxWidth: 720, margin: "40px auto" }}>
      <p><Link href="/dashboard">&larr; Dashboard</Link></p>
      <h1>Campaigns</h1>
      <form action={createCampaign} style={{ display: "flex", gap: 8, margin: "16px 0" }}>
        <input name="name" required maxLength={120} placeholder="Campaign name" style={{ flex: 1, padding: 6 }} />
        <button type="submit">New campaign</button>
      </form>
      {error && <p style={{ color: "crimson" }}>Could not load campaigns: {error.message}</p>}
      {!error && !campaigns?.length && <p>No campaigns yet. Create one above.</p>}
      <ul style={{ listStyle: "none", padding: 0 }}>
        {campaigns?.map((c) => (
          <li key={c.id} style={{ padding: "8px 0", borderBottom: "1px solid #ddd" }}>
            <Link href={`/campaigns/${c.id}`}>{c.name}</Link>{" "}
            <span style={{ color: "#666" }}>
              · {c.status} · {c.created_at ? new Date(c.created_at).toLocaleDateString() : ""}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">&larr; Dashboard</Link>
      <h1 className="mt-2 text-2xl font-semibold">Campaigns</h1>
      <form action={createCampaign} className="my-4 flex gap-2">
        <Input name="name" required maxLength={120} placeholder="Campaign name" />
        <Button type="submit">New campaign</Button>
      </form>
      {error && <p className="text-sm text-destructive">Could not load campaigns: {error.message}</p>}
      {!error && !campaigns?.length && <p className="text-sm text-muted-foreground">No campaigns yet. Create one above.</p>}
      <ul className="divide-y border-y">
        {campaigns?.map((c) => (
          <li key={c.id} className="py-2 text-sm">
            <Link href={`/campaigns/${c.id}`} className="font-medium hover:underline">{c.name}</Link>{" "}
            <span className="text-muted-foreground">
              · {c.status} · {c.created_at ? new Date(c.created_at).toLocaleDateString() : ""}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}

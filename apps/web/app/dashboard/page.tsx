import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { count } = await supabase.from("campaigns").select("id", { count: "exact", head: true });

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-muted-foreground">{user.email}</span>
          <Link href="/campaigns" className="hover:underline">Campaigns</Link>
          <Link href="/settings" className="hover:underline">Settings</Link>
          <form action="/auth/signout" method="post">
            <Button type="submit" variant="outline" size="sm">Sign out</Button>
          </form>
        </div>
      </header>
      <p className="text-sm">{count ? `${count} campaign(s).` : "No campaigns yet. Connect Gmail in Settings to get started."}</p>
    </main>
  );
}

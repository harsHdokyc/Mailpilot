import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { count } = await supabase.from("campaigns").select("id", { count: "exact", head: true });

  return (
    <main style={{ maxWidth: 720, margin: "40px auto" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Dashboard</h1>
        <span>
          {user.email} · <Link href="/campaigns">Campaigns</Link> · <Link href="/settings">Settings</Link> ·{" "}
          <form action="/auth/signout" method="post" style={{ display: "inline" }}>
            <button type="submit">Sign out</button>
          </form>
        </span>
      </header>
      {count ? <p>{count} campaign(s).</p> : <p>No campaigns yet. Connect Gmail in Settings to get started.</p>}
    </main>
  );
}

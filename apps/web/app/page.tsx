import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");

  const { data, error } = await supabase.from("templates").select("slug, description").eq("is_system", true);
  return (
    <main style={{ maxWidth: 720, margin: "40px auto" }}>
      <h1>MailPilot</h1>
      <p><Link href="/login">Sign in with Google</Link></p>
      <h2>Ready-made templates</h2>
      {error ? <p>Error: {error.message}</p> : <ul>{data?.map((t) => <li key={t.slug}><b>{t.slug}</b> — {t.description}</li>)}</ul>}
    </main>
  );
}

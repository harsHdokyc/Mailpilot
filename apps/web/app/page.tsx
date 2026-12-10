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
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-2xl font-semibold">MailPilot</h1>
      <p><Link href="/login" className="underline underline-offset-4">Sign in with Google</Link></p>
      <h2 className="text-lg font-semibold">Ready-made templates</h2>
      {error ? <p className="text-sm text-destructive">Error: {error.message}</p> : <ul className="list-inside list-disc text-sm">{data?.map((t) => <li key={t.slug}><b>{t.slug}</b> — {t.description}</li>)}</ul>}
    </main>
  );
}

import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CampaignsView } from "./campaigns-view";

// Creating a campaign stays a server action (it redirects into the new campaign); the list itself loads client-side and is cached.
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

export default function Campaigns() {
  return (
    <Suspense fallback={null}>
      <CampaignsView createAction={createCampaign} />
    </Suspense>
  );
}

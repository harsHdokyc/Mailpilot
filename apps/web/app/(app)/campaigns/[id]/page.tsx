import { Suspense } from "react";
import { CampaignView } from "./campaign-view";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <CampaignView id={id} />
    </Suspense>
  );
}

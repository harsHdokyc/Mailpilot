import { Skeleton } from "@/components/ui/skeleton";

// Also covers /campaigns/[id]: a loading.tsx inside [id] trips a Next 15.5 build invariant ("no direct app page entry found") in this repo.
export default function Loading() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-9 w-full" />
      {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-8 w-full" />)}
    </main>
  );
}

import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-6 w-20" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-9 w-48" />
    </main>
  );
}

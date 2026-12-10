import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <div className="flex items-center justify-between"><Skeleton className="h-8 w-40" /><Skeleton className="h-8 w-64" /></div>
      <Skeleton className="h-5 w-56" />
    </main>
  );
}

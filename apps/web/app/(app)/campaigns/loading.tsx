import { Skeleton } from "@/components/ui/skeleton";

// The list rows, used by the view while its data first loads (the heading and the new-campaign line are already on screen).
export function ListSkeleton() {
  return (
    <div className="border-t border-foreground">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex min-h-[92px] items-center gap-6 border-b border-border">
          <Skeleton className="h-3 w-6" />
          <div className="flex-1 space-y-2"><Skeleton className="h-7 w-2/3 max-w-md" /><Skeleton className="h-3 w-40" /></div>
          <Skeleton className="h-4 w-24 max-lg:hidden" />
          <Skeleton className="h-4 w-48 max-lg:hidden" />
        </div>
      ))}
    </div>
  );
}

// Route-level state for /campaigns and /campaigns/[id] (a loading.tsx inside [id] trips a Next 15.5 build invariant in this repo).
export default function Loading() {
  return (
    <div>
      <Skeleton className="h-16 w-full max-w-3xl" />
      <Skeleton className="my-9 h-10 w-full max-w-[980px]" />
      <ListSkeleton />
    </div>
  );
}

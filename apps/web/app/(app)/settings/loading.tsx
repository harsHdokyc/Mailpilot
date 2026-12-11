import { Skeleton } from "@/components/ui/skeleton";

// The part under the heading, used by the view while its data first loads.
export function BodySkeleton() {
  return (
    <div className="mt-14 max-w-[1100px] space-y-6 lg:ml-[340px]">
      <Skeleton className="h-32 w-full" />
      {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />)}
    </div>
  );
}

export default function Loading() {
  return (
    <div>
      <Skeleton className="h-16 w-full max-w-xl" />
      <BodySkeleton />
    </div>
  );
}

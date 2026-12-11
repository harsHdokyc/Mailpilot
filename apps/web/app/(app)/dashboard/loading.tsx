import { Skeleton } from "@/components/ui/skeleton";

// Shown in the main area only (the frame stays put), both as the route loading state and while Today's data first loads.
export default function Loading() {
  return (
    <div>
      <Skeleton className="h-20 w-full max-w-4xl" />
      <Skeleton className="mb-14 mt-6 h-3 w-80" />
      <div className="mb-16 grid gap-14 lg:grid-cols-[1fr_360px]">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
      <div className="border-t border-foreground">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="flex min-h-[76px] items-center border-b border-border"><Skeleton className="h-7 w-1/2 max-w-md" /></div>)}
      </div>
    </div>
  );
}

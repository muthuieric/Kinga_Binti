import { T } from "@/lib/i18n";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status">
      <span className="sr-only">
        <T k="loading" />
      </span>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-3 h-10 w-80 max-w-full" />
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}

import { Container, Skeleton } from "@/components/ui";

/**
 * Instant feedback for storefront navigations: the header and footer stay on screen and this placeholder
 * appears immediately while a page that isn't already prefetched/cached is fetched.
 */
export default function StorefrontLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="border-b border-border bg-surface">
        <Container className="py-8">
          <Skeleton className="mb-3 h-4 w-48" />
          <Skeleton className="h-10 w-2/3 max-w-xl" />
          <Skeleton className="mt-3 h-4 w-1/2 max-w-lg" />
        </Container>
      </div>
      <Container className="grid grid-cols-2 gap-3 py-8 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface">
            <Skeleton className="aspect-square rounded-none" />
            <div className="space-y-2 p-4"><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" /></div>
          </div>
        ))}
      </Container>
    </div>
  );
}

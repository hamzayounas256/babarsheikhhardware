import { Container, Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <Container className="py-6" aria-busy="true">
      <Skeleton className="mb-6 h-10 w-2/3" />
      <div className="grid gap-8 lg:grid-cols-2"><Skeleton className="aspect-square" /><div className="space-y-4"><Skeleton className="h-10 w-40" /><Skeleton className="h-24" /><Skeleton className="h-12" /></div></div>
    </Container>
  );
}


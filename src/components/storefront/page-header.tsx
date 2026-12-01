import { Container } from "@/components/ui";
import { Breadcrumbs } from "./catalog";

export function PageHeader({ title, intro, crumbs, lang, children }: {
  title: string; intro?: string | null; crumbs?: { label: string; path?: string }[]; lang: string; children?: React.ReactNode;
}) {
  return (
    <div className="border-b border-border bg-surface">
      <Container className="py-8">
        {crumbs && <Breadcrumbs items={crumbs} lang={lang} />}
        <h1 className="text-3xl font-extrabold text-navy sm:text-4xl">{title}</h1>
        {intro && <p className="mt-2 max-w-3xl text-muted">{intro}</p>}
        {children}
      </Container>
    </div>
  );
}

export function ListingSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[16rem_1fr]" aria-busy="true">
      <div className="hidden space-y-3 lg:block">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-8 animate-pulse rounded-card bg-surface-muted" />)}</div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-card bg-surface-muted" />)}</div>
    </div>
  );
}

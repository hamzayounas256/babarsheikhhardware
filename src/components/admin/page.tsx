import Link from "next/link";
import { cn } from "@/lib/utils/cn";

export function AdminPage({ title, description, actions, back, children, className }: {
  title: string; description?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string };
  children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-7xl", className)}>
      {back && <Link href={back.href} className="mb-2 inline-block text-sm font-semibold text-muted hover:text-foreground">← {back.label}</Link>}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold text-navy sm:text-3xl">{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, children, className, actions }: { title?: React.ReactNode; children: React.ReactNode; className?: string; actions?: React.ReactNode }) {
  return (
    <section className={cn("rounded-card border border-border bg-surface p-4 sm:p-5", className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-bold text-navy">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function DataTable({ head, children, empty }: { head: React.ReactNode[]; children: React.ReactNode; empty?: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full min-w-[36rem] text-sm">
        <thead className="bg-surface-muted text-start text-xs uppercase tracking-wide text-muted">
          <tr>{head.map((h, i) => <th key={i} scope="col" className="px-4 py-3 text-start font-bold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export function StatusBadge({ value }: { value: string | null | undefined }) {
  const v = value ?? "";
  const tone =
    ["published", "active", "paid", "accepted", "approved", "completed", "won", "received", "in_stock"].includes(v) ? "bg-green-50 text-green-800 border-green-200"
    : ["draft", "new", "new_request", "planned", "issued", "sent", "partially_paid"].includes(v) ? "bg-blue-50 text-blue-800 border-blue-200"
    : ["archived", "cancelled", "declined", "lost", "void", "closed", "superseded", "rejected", "expired", "out_of_stock"].includes(v) ? "bg-slate-100 text-slate-700 border-slate-200"
    : "bg-amber-50 text-amber-900 border-amber-200";
  return <span className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize", tone)}>{v.replace(/_/g, " ") || "—"}</span>;
}

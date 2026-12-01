import Link from "next/link";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-navy px-4 py-12">
      <div className="w-full max-w-md rounded-card bg-surface p-6 shadow-card sm:p-8">
        <Link href="/" className="mb-6 block text-sm font-semibold text-muted hover:text-foreground">← Website</Link>
        <h1 className="text-2xl font-extrabold text-navy">{title}</h1>
        {subtitle && <p className="mb-6 mt-1 text-sm text-muted">{subtitle}</p>}
        {children}
      </div>
    </main>
  );
}

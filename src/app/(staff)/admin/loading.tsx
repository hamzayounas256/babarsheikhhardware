/**
 * Shown instantly inside the admin shell while a page's data loads, so every sidebar click responds
 * immediately instead of waiting for the server (each admin page reads the session and the database).
 */
export default function AdminLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-2 h-9 w-64 rounded-card bg-surface-muted" />
      <div className="mb-8 h-4 w-96 max-w-full rounded-card bg-surface-muted" />
      <div className="space-y-3 rounded-card border border-border bg-surface p-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="h-10 w-10 rounded bg-surface-muted" />
            <div className="h-4 flex-1 rounded bg-surface-muted" />
            <div className="h-4 w-24 rounded bg-surface-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

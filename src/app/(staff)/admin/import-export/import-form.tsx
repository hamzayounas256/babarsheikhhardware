"use client";

import { useState, useTransition } from "react";
import { importProducts, type ImportRow } from "@/features/admin/import-actions";
import { Alert, Button } from "@/components/ui";

export function ImportForm() {
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [result, setResult] = useState<{ rows: ImportRow[]; created: number; updated: number; dry: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (dry: boolean) => text && start(async () => {
    const r = await importProducts(text, dry);
    if (!r.ok) { setError(r.error); setResult(null); return; }
    setError(null); setResult({ ...r, dry });
  });
  const errors = result?.rows.filter((r) => r.action === "error") ?? [];
  return (
    <div>
      <label htmlFor="csv" className="mb-1 block text-sm font-semibold">CSV file</label>
      <input id="csv" type="file" accept=".csv,text/csv" className="mb-3 block text-sm" onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        if (f.size > 5_000_000) { setError("File too large (max 5 MB)."); return; }
        setName(f.name); setText(await f.text()); setResult(null); setError(null);
      }} />
      {error && <Alert tone="danger" className="mb-3">{error}</Alert>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={!text} loading={pending} onClick={() => run(true)}>Check file</Button>
        <Button type="button" disabled={!text || !result?.dry || errors.length > 0} loading={pending} onClick={() => window.confirm(`Import ${name}?`) && run(false)}>Import</Button>
      </div>
      {result && (
        <div className="mt-4">
          <Alert tone={errors.length ? "warning" : "success"} className="mb-3">
            {result.dry ? "Check complete: " : "Imported: "}{result.created} new, {result.updated} price updates, {errors.length} problem row(s){errors.length && result.dry ? " — fix them and check again." : "."}
          </Alert>
          <div className="max-h-80 overflow-auto rounded-card border border-border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-surface-muted"><tr><th className="p-2 text-start">Line</th><th className="p-2 text-start">SKU</th><th className="p-2 text-start">Name</th><th className="p-2 text-start">Result</th></tr></thead>
              <tbody>{result.rows.map((r) => <tr key={r.line} className={r.action === "error" ? "bg-red-50" : ""}><td className="p-2">{r.line}</td><td className="p-2 font-mono">{r.sku}</td><td className="p-2">{r.name}</td><td className="p-2">{r.action}{r.message ? ` — ${r.message}` : ""}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

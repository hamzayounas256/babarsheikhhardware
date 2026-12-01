"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { bulkSetProductStatus, duplicateProduct } from "@/features/admin/catalog-actions";
import { formatDate, formatPKR } from "@/lib/utils/format";
import { mediaUrl } from "@/lib/media";
import { Alert, Button } from "@/components/ui";
import { StatusBadge } from "@/components/admin/page";

export type ProductRow = {
  id: string; name: string; slug: string; status: string; product_type: string; price_mode: string; updated_at: string;
  brand: { name: string } | null;
  product_variants: { sku: string; retail_price: string | null; discount_price: string | null; availability: string; archived_at: string | null }[];
  product_media: { is_primary: boolean; media: { storage_path: string } | null }[];
};

export function ProductTable({ rows }: { rows: ProductRow[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ tone: "success" | "danger" | "warning"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const all = rows.length > 0 && sel.length === rows.length;

  const bulk = (status: "draft" | "published" | "archived") => start(async () => {
    const r = await bulkSetProductStatus(sel, status);
    if (!r.ok) { setMsg({ tone: "danger", text: r.error }); return; }
    setMsg({ tone: r.failed.length ? "warning" : "success", text: `${r.done} updated.${r.failed.length ? ` Some could not be changed: ${r.failed.join(" ")}` : ""}` });
    setSel([]); router.refresh();
  });

  return (
    <>
      {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
      {sel.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface p-2">
          <span className="px-2 text-sm font-semibold">{sel.length} selected</span>
          <Button size="sm" onClick={() => bulk("published")} loading={pending}>Publish</Button>
          <Button size="sm" variant="outline" onClick={() => bulk("draft")} disabled={pending}>Move to draft</Button>
          <Button size="sm" variant="outline" onClick={() => bulk("archived")} disabled={pending}>Archive</Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[48rem] text-sm">
          <thead className="bg-surface-muted text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="w-10 px-3 py-3"><input type="checkbox" aria-label="Select all" checked={all} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.id) : [])} className="h-4 w-4" /></th>
              <th className="px-3 py-3 text-start">Product</th><th className="px-3 py-3 text-start">SKUs</th><th className="px-3 py-3 text-start">Price</th>
              <th className="px-3 py-3 text-start">Status</th><th className="px-3 py-3 text-start">Updated</th><th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((p) => {
              const vs = p.product_variants.filter((v) => !v.archived_at);
              const prices = vs.map((v) => v.discount_price ?? v.retail_price).filter((x) => x !== null).map(Number);
              const img = p.product_media.find((m) => m.is_primary)?.media ?? p.product_media[0]?.media;
              return (
                <tr key={p.id} className="hover:bg-surface-muted/60">
                  <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${p.name}`} checked={sel.includes(p.id)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)))} className="h-4 w-4" /></td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {img ? <img src={mediaUrl(img.storage_path)!} alt="" className="h-10 w-10 rounded object-cover" /> : <span className="h-10 w-10 rounded bg-surface-muted" aria-hidden />}
                      <div className="min-w-0">
                        <Link href={`/admin/products/${p.id}`} className="font-semibold text-navy hover:underline">{p.name}</Link>
                        <p className="text-xs text-muted">{p.brand?.name ?? "—"} · {p.product_type.replace("_", " ")}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{vs.slice(0, 2).map((v) => v.sku).join(", ")}{vs.length > 2 ? ` +${vs.length - 2}` : ""}{!vs.length && <span className="font-sans text-danger">No variants</span>}</td>
                  <td className="px-3 py-2">{p.price_mode === "request_quote" ? "On request" : prices.length ? `${prices.length > 1 ? "from " : ""}${formatPKR(Math.min(...prices))}` : "—"}</td>
                  <td className="px-3 py-2"><StatusBadge value={p.status} /></td>
                  <td className="px-3 py-2 text-xs text-muted">{formatDate(p.updated_at)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-end">
                    <Link href={`/admin/products/${p.id}`} className="me-3 inline-flex h-8 items-center rounded-card bg-navy px-3 text-xs font-bold text-white hover:brightness-125">Edit</Link>
                    {p.status === "published" && (
                      <a href={`/products/${p.slug}`} target="_blank" rel="noopener noreferrer" className="me-3 text-xs font-semibold text-orange-strong hover:underline">View ↗</a>
                    )}
                    <button type="button" className="text-xs font-semibold text-muted hover:text-foreground" disabled={pending}
                      onClick={() => start(async () => { const r = await duplicateProduct(p.id); if (r.ok) router.push(`/admin/products/${r.id}`); else setMsg({ tone: "danger", text: r.error }); })}>
                      Duplicate
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="p-8 text-center text-muted">No products found.</p>}
      </div>
    </>
  );
}

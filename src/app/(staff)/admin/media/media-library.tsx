"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { deleteMedia, listMedia, mediaUsage, updateMedia, uploadMedia, type MediaItem } from "@/features/admin/actions";
import { mediaUrl } from "@/lib/media";
import { formatDate } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { Alert, Button, Field, Input, Select } from "@/components/ui";

export function MediaLibrary() {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "image" | "document">("all");
  const [page, setPage] = useState(1);
  const [folder, setFolder] = useState("products");
  const [sel, setSel] = useState<MediaItem | null>(null);
  const [usage, setUsage] = useState<{ type: string; label: string }[] | null>(null);
  const [meta, setMeta] = useState({ alt_text: "", alt_text_ur: "", caption: "" });
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const load = (p = page, k = kind) => start(async () => { const r = await listMedia({ q, page: p, kind: k }); setItems(r.items); setTotal(r.total); });
  // first fetch from the server (external data source)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(1); }, []);
  const select = (m: MediaItem) => {
    setSel(m);
    setMeta({ alt_text: m.alt_text ?? "", alt_text_ur: m.alt_text_ur ?? "", caption: m.caption ?? "" });
    setUsage(null);
    mediaUsage(m.id).then(setUsage);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div>
        {msg && <Alert tone={msg.tone} className="mb-3">{msg.text}</Alert>}
        <div className="mb-4 flex flex-wrap items-end gap-2">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); load(1); }}>
            <label htmlFor="mq" className="sr-only">Search</label>
            <Input id="mq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search file name or alt text" className="w-56" />
            <Button type="submit" variant="outline">Search</Button>
          </form>
          <label htmlFor="mk" className="sr-only">Type</label>
          <Select id="mk" value={kind} onChange={(e) => { const k = e.target.value as typeof kind; setKind(k); setPage(1); load(1, k); }} className="w-36"><option value="all">All files</option><option value="image">Images</option><option value="document">PDFs</option></Select>
          <div className="ms-auto flex items-end gap-2">
            <label htmlFor="mf" className="sr-only">Folder</label>
            <Select id="mf" value={folder} onChange={(e) => setFolder(e.target.value)} className="w-36">
              {["products", "categories", "brands", "banners", "pages", "services", "blog", "gallery", "branding", "general"].map((f) => <option key={f} value={f}>{f}</option>)}
            </Select>
            <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif,image/gif,application/pdf" className="hidden" onChange={(e) => {
              const files = e.target.files; if (!files?.length) return;
              const fd = new FormData(); fd.set("folder", folder); for (const f of Array.from(files)) fd.append("files", f);
              start(async () => { const r = await uploadMedia(fd); setMsg(r.ok ? { tone: "success", text: `${r.items.length} file(s) uploaded.` } : { tone: "danger", text: r.error }); if (r.ok) { setPage(1); load(1); } });
              e.target.value = "";
            }} />
            <Button type="button" variant="accent" loading={pending} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />Upload</Button>
          </div>
        </div>
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5" aria-busy={pending}>
          {items.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => select(m)} aria-pressed={sel?.id === m.id}
                className={cn("block w-full overflow-hidden rounded-card border-2 bg-surface text-start", sel?.id === m.id ? "border-orange" : "border-border")}>
                <span className="relative block aspect-square bg-surface-muted">
                  {m.kind === "document" ? <span className="flex h-full items-center justify-center font-bold text-steel">PDF</span>
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img src={mediaUrl(m.storage_path)!} alt={m.alt_text ?? ""} loading="lazy" className="h-full w-full object-cover" />}
                </span>
                <span className="block truncate px-2 py-1 text-xs">{m.original_name}</span>
              </button>
            </li>
          ))}
        </ul>
        {!items.length && !pending && <p className="p-10 text-center text-muted">No files found.</p>}
        {total > 48 && (
          <nav className="mt-4 flex items-center gap-3 text-sm" aria-label="Pages">
            <Button size="sm" variant="outline" disabled={page === 1} onClick={() => { setPage(page - 1); load(page - 1); }}>Previous</Button>
            <span>Page {page} of {Math.ceil(total / 48)}</span>
            <Button size="sm" variant="outline" disabled={page * 48 >= total} onClick={() => { setPage(page + 1); load(page + 1); }}>Next</Button>
          </nav>
        )}
      </div>
      <aside className="h-fit rounded-card border border-border bg-surface p-4 lg:sticky lg:top-20">
        {!sel ? <p className="text-sm text-muted">Select a file to see details.</p> : (
          <>
            {sel.kind !== "document"
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={mediaUrl(sel.storage_path)!} alt={sel.alt_text ?? ""} className="mb-3 w-full rounded-card" />
              : <a href={mediaUrl(sel.storage_path)!} target="_blank" rel="noopener noreferrer" className="mb-3 block font-semibold underline">Open PDF</a>}
            <p className="break-all text-xs text-muted">{sel.original_name} · {(sel.size_bytes / 1024).toFixed(0)} KB{sel.width ? ` · ${sel.width}×${sel.height}` : ""} · {formatDate(sel.created_at)}</p>
            <form className="mt-3" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await updateMedia(sel.id, meta); setMsg(r.ok ? { tone: "success", text: "Saved." } : { tone: "danger", text: r.error }); if (r.ok) load(); }); }}>
              <Field label="Alt text (describe the image)" htmlFor="ma-a" help="Helps blind visitors and Google"><Input id="ma-a" value={meta.alt_text} onChange={(e) => setMeta({ ...meta, alt_text: e.target.value })} /></Field>
              <Field label="Alt text (اردو)" htmlFor="ma-u"><Input id="ma-u" dir="rtl" value={meta.alt_text_ur} onChange={(e) => setMeta({ ...meta, alt_text_ur: e.target.value })} /></Field>
              <Field label="Caption" htmlFor="ma-c"><Input id="ma-c" value={meta.caption} onChange={(e) => setMeta({ ...meta, caption: e.target.value })} /></Field>
              <Button type="submit" size="sm" loading={pending}>Save</Button>
            </form>
            <div className="mt-4 border-t border-border pt-3 text-sm">
              <p className="font-semibold">Used by</p>
              {usage === null ? <p className="text-muted">Checking…</p> : usage.length ? <ul className="list-disc ps-5">{usage.map((u, i) => <li key={i}>{u.type}: {u.label}</li>)}</ul> : <p className="text-muted">Not used anywhere.</p>}
              <Button type="button" size="sm" variant="ghost" className="mt-2 text-danger" disabled={pending || (usage?.length ?? 1) > 0}
                onClick={() => window.confirm("Delete this file permanently?") && start(async () => { const r = await deleteMedia(sel.id); setMsg(r.ok ? { tone: "success", text: "File deleted." } : { tone: "danger", text: r.error }); if (r.ok) { setSel(null); load(); } })}>
                Delete file
              </Button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

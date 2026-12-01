"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import * as Dialog from "@radix-ui/react-dialog";
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, Redo, Undo, Trash2, ArrowUp, ArrowDown, Plus, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { mediaUrl } from "@/lib/media";
import { listMedia, listRelationOptions, uploadMedia, type MediaItem } from "@/features/admin/actions";
import { Button, Input, Select, Textarea } from "@/components/ui";

// ---------------------------------------------------------------------------
// Rich text (output is sanitized again on the server before saving)
// ---------------------------------------------------------------------------
export function RichTextEditor({ value, onChange, id, dir = "ltr" }: { value: string; onChange: (html: string) => void; id: string; dir?: "ltr" | "rtl" }) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] } }), Link.configure({ openOnClick: false, protocols: ["http", "https", "mailto", "tel"] })],
    content: value || "",
    editorProps: { attributes: { id, dir, class: "prose-content min-h-40 px-3 py-2.5 focus:outline-none", "aria-multiline": "true", role: "textbox" } },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });
  if (!editor) return <div className="min-h-40 rounded-card border border-border bg-surface-muted" />;
  const btn = (label: string, active: boolean, onClick: () => void, Icon: typeof Bold) => (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={active} title={label}
      className={cn("inline-flex h-8 w-8 items-center justify-center rounded hover:bg-surface-muted", active && "bg-surface-muted text-navy")}>
      <Icon className="h-4 w-4" />
    </button>
  );
  return (
    <div className="rounded-card border border-border bg-surface focus-within:border-navy">
      <div className="flex flex-wrap gap-0.5 border-b border-border p-1" role="toolbar" aria-label="Formatting">
        {btn("Bold", editor.isActive("bold"), () => editor.chain().focus().toggleBold().run(), Bold)}
        {btn("Italic", editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run(), Italic)}
        {btn("Heading", editor.isActive("heading", { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), Heading2)}
        {btn("Sub-heading", editor.isActive("heading", { level: 3 }), () => editor.chain().focus().toggleHeading({ level: 3 }).run(), Heading3)}
        {btn("Bullet list", editor.isActive("bulletList"), () => editor.chain().focus().toggleBulletList().run(), List)}
        {btn("Numbered list", editor.isActive("orderedList"), () => editor.chain().focus().toggleOrderedList().run(), ListOrdered)}
        {btn("Quote", editor.isActive("blockquote"), () => editor.chain().focus().toggleBlockquote().run(), Quote)}
        {btn("Link", editor.isActive("link"), () => {
          const prev = editor.getAttributes("link").href as string | undefined;
          const url = window.prompt("Link address (https://… or /page)", prev ?? "https://");
          if (url === null) return;
          if (!url) { editor.chain().focus().unsetLink().run(); return; }
          if (!/^(https?:\/\/|\/|mailto:|tel:)/i.test(url)) { window.alert("Use https://, /page, mailto: or tel: links only."); return; }
          editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
        }, Link2)}
        {btn("Undo", false, () => editor.chain().focus().undo().run(), Undo)}
        {btn("Redo", false, () => editor.chain().focus().redo().run(), Redo)}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Media picker (library + upload)
// ---------------------------------------------------------------------------
export function MediaPickerDialog(props: {
  open: boolean; onOpenChange: (o: boolean) => void; onPick: (items: MediaItem[]) => void; multiple?: boolean; folder?: string; kind?: "image" | "document" | "all";
}) {
  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/50" />
        <Dialog.Content className="fixed inset-2 z-[71] flex flex-col rounded-card bg-surface shadow-card sm:inset-8 lg:inset-x-[10%]">
          {/* mounted only while open: selection and search start fresh every time */}
          {props.open && <PickerBody {...props} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PickerBody({ onOpenChange, onPick, multiple, folder = "general", kind = "image" }: {
  onOpenChange: (o: boolean) => void; onPick: (items: MediaItem[]) => void; multiple?: boolean; folder?: string; kind?: "image" | "document" | "all";
}) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const load = (term: string) => start(async () => setItems((await listMedia({ q: term, kind })).items));
  // initial fetch from the server when the picker opens (synchronising with an external source)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(""); }, []);

  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    const fd = new FormData();
    fd.set("folder", folder);
    for (const f of Array.from(files)) fd.append("files", f);
    setError(null);
    start(async () => {
      const r = await uploadMedia(fd);
      if (!r.ok) { setError(r.error); return; }
      setItems((cur) => [...r.items, ...cur]);
      setSelected((cur) => (multiple ? [...cur, ...r.items.map((i) => i.id)] : [r.items[0].id]));
    });
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border p-4">
        <Dialog.Title className="text-lg font-bold">Media library</Dialog.Title>
        <Dialog.Description className="sr-only">Choose an existing file or upload a new one</Dialog.Description>
        <form className="ms-auto flex gap-2" onSubmit={(e) => { e.preventDefault(); load(q); }}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="h-9 w-40 sm:w-56" aria-label="Search media" />
        </form>
        <input ref={fileRef} type="file" multiple accept={kind === "document" ? "application/pdf" : "image/jpeg,image/png,image/webp,image/avif,image/gif,application/pdf"} className="hidden" onChange={(e) => upload(e.target.files)} />
        <Button type="button" size="sm" variant="accent" onClick={() => fileRef.current?.click()} loading={pending}><Upload className="h-4 w-4" />Upload</Button>
        <Dialog.Close className="inline-flex h-9 w-9 items-center justify-center rounded-card hover:bg-surface-muted" aria-label="Close"><X className="h-5 w-5" /></Dialog.Close>
      </div>
      {error && <p role="alert" className="mx-4 mt-3 rounded-card bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex-1 overflow-y-auto p-4">
        {!items.length && !pending && <p className="py-10 text-center text-muted">No files yet. Upload your first image.</p>}
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {items.map((m) => {
            const on = selected.includes(m.id);
            return (
              <li key={m.id}>
                <button type="button" aria-pressed={on} onClick={() => setSelected((cur) => (on ? cur.filter((x) => x !== m.id) : multiple ? [...cur, m.id] : [m.id]))}
                  className={cn("block w-full overflow-hidden rounded-card border-2 bg-surface-muted text-start", on ? "border-orange" : "border-transparent hover:border-border")}>
                  <span className="relative block aspect-square">
                    {m.kind === "document"
                      ? <span className="flex h-full items-center justify-center text-sm font-bold text-steel">PDF</span>
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={mediaUrl(m.storage_path)!} alt={m.alt_text ?? ""} className="h-full w-full object-cover" loading="lazy" />}
                  </span>
                  <span className="block truncate px-1.5 py-1 text-xs">{m.original_name ?? m.alt_text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex justify-end gap-2 border-t border-border p-4">
        <Dialog.Close asChild><Button variant="outline" type="button">Cancel</Button></Dialog.Close>
        <Button type="button" disabled={!selected.length} onClick={() => { onPick(items.filter((i) => selected.includes(i.id))); onOpenChange(false); }}>
          Use {selected.length > 1 ? `${selected.length} files` : "selected"}
        </Button>
      </div>
    </>
  );
}

export type PickedMedia = { id: string; storage_path: string; alt_text?: string | null; kind?: string };

export function MediaField({ id, value, preview, onChange, folder, kind = "image" }: {
  id: string; value: string | null; preview?: PickedMedia | null; onChange: (id: string | null, m?: PickedMedia | null) => void; folder?: string; kind?: "image" | "document";
}) {
  const [open, setOpen] = useState(false);
  // undefined = show the server-provided preview; otherwise what the user just picked/removed
  const [picked, setPicked] = useState<PickedMedia | null | undefined>(undefined);
  const current = picked === undefined ? preview ?? null : picked;
  const setCurrent = (m: PickedMedia | null) => setPicked(m);
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-card border border-border bg-surface-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value && current && current.kind !== "document" && <img src={mediaUrl(current.storage_path)!} alt="" className="h-full w-full object-cover" />}
        {value && current?.kind === "document" && <span className="flex h-full items-center justify-center text-xs font-bold">PDF</span>}
        {value && !current && <span className="flex h-full items-center justify-center text-xs text-muted">Selected</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button id={id} type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>{value ? "Change" : "Choose"} {kind === "document" ? "file" : "image"}</Button>
        {value && <Button type="button" variant="ghost" size="sm" onClick={() => { setCurrent(null); onChange(null, null); }}>Remove</Button>}
      </div>
      <MediaPickerDialog open={open} onOpenChange={setOpen} folder={folder} kind={kind}
        onPick={(items) => { const m = items[0]; setCurrent(m); onChange(m.id, m); }} />
    </div>
  );
}

export function MediaListField({ value, onChange, previews, folder }: {
  value: { media_id: string; caption?: string }[]; onChange: (v: { media_id: string; caption?: string }[]) => void;
  previews: Record<string, PickedMedia>; folder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [map, setMap] = useState<Record<string, PickedMedia>>(previews);
  const move = (i: number, d: number) => { const n = [...value]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n); };
  return (
    <div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {value.map((v, i) => (
          <li key={v.media_id} className="flex items-center gap-2 rounded-card border border-border p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={map[v.media_id] ? mediaUrl(map[v.media_id].storage_path)! : ""} alt="" className="h-14 w-14 rounded object-cover" />
            <Input value={v.caption ?? ""} placeholder="Caption" aria-label="Caption" className="h-9"
              onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, caption: e.target.value } : x)))} />
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="p-1 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" aria-label="Move down" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="p-1 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((_, k) => k !== i))} className="p-1 text-danger"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add photos</Button>
      <MediaPickerDialog open={open} onOpenChange={setOpen} multiple folder={folder}
        onPick={(items) => {
          setMap((m) => ({ ...m, ...Object.fromEntries(items.map((i) => [i.id, i])) }));
          onChange([...value, ...items.filter((i) => !value.some((v) => v.media_id === i.id)).map((i) => ({ media_id: i.id }))]);
        }} />
    </div>
  );
}

export function StepsField({ value, onChange }: { value: { title: string; text?: string }[]; onChange: (v: { title: string; text?: string }[]) => void }) {
  return (
    <div className="space-y-2">
      {value.map((s, i) => (
        <div key={i} className="flex gap-2 rounded-card border border-border p-2">
          <span className="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">{i + 1}</span>
          <div className="flex-1 space-y-2">
            <Input value={s.title} placeholder="Step title" aria-label={`Step ${i + 1} title`} onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))} />
            <Textarea value={s.text ?? ""} rows={2} placeholder="Details (optional)" aria-label={`Step ${i + 1} details`} onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))} />
          </div>
          <button type="button" aria-label="Remove step" onClick={() => onChange(value.filter((_, k) => k !== i))} className="self-start p-2 text-danger"><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, { title: "" }])}><Plus className="h-4 w-4" />Add step</Button>
    </div>
  );
}

export function RelationSelect({ id, table, labelColumn, value, onChange, placeholder = "— None —" }: {
  id: string; table: string; labelColumn: string; value: string | null; onChange: (v: string | null) => void; placeholder?: string;
}) {
  const [opts, setOpts] = useState<{ value: string; label: string }[] | null>(null);
  useEffect(() => { listRelationOptions(table, labelColumn).then(setOpts); }, [table, labelColumn]);
  return (
    <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} disabled={!opts}>
      <option value="">{opts ? placeholder : "Loading…"}</option>
      {opts?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </Select>
  );
}

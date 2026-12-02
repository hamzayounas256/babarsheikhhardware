"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { getDictionary } from "@/lib/i18n/config";
import { cn } from "@/lib/utils/cn";
import { formatPKR } from "@/lib/utils/format";
import { ArtTile } from "@/components/ui/art";
import { mediaUrl, type MediaRef } from "@/lib/media";
import { useBasket, useCompare } from "./stores";
import { Button } from "@/components/ui";

export function CompareToggle({ id, labels }: { id: string; labels: { add: string; added: string } }) {
  const { has, toggle } = useCompare();
  const on = has(id);
  return (
    <button type="button" onClick={() => toggle(id)} aria-pressed={on}
      className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-semibold", on ? "text-navy" : "text-muted hover:text-foreground")}>
      <span className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-navy bg-navy text-white" : "border-border")} aria-hidden>
        {on && "✓"}
      </span>
      {on ? labels.added : labels.add}
    </button>
  );
}

export type ClientVariant = {
  id: string; sku: string; name: string | null; price: number | null; compareAt: number | null; availability: string;
  isDefault: boolean; unit: { name: string; name_ur: string | null } | null; options: Record<string, string>;
  images: MediaRef[]; tiers: { min: number; price: number }[];
};
export type ClientAxis = {
  id: string; name: string; name_ur: string | null; input_type: string;
  options: { id: string; value: string; label: string | null; label_ur: string | null; color_hex: string | null }[];
};

type Labels = {
  addToBasket: string; added: string; quantity: string; decrease: string; increase: string; priceOnRequest: string;
  whatsapp: string; sku: string; unavailableCombo: string; share: string; copied: string; selectOption: string; viewBasket: string;
  availability: Record<string, string>;
};

/**
 * Variant-aware purchase panel. Only REAL configured combinations are selectable; switching any option
 * updates price, SKU, availability and images together, so a price never belongs to another variant.
 */
export function ProductPurchase({
  product, variants, axes, gallery, lang, labels, whatsappNumber, basketHref, pageUrl, artHint,
}: {
  /** category path + name: picks the illustration shown while the product has no photo */
  artHint?: string;
  product: { id: string; slug: string; name: string; priceMode: string };
  variants: ClientVariant[]; axes: ClientAxis[]; gallery: MediaRef[]; lang: string; labels: Labels;
  whatsappNumber: string | null; basketHref: string; pageUrl: string;
}) {
  const initial = variants.find((v) => v.isDefault && v.availability !== "discontinued") ?? variants[0];
  const [selected, setSelected] = useState<Record<string, string>>(initial?.options ?? {});
  const [qty, setQty] = useState(1);
  const [flash, setFlash] = useState<string | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const { add } = useBasket();

  const match = useMemo(() => {
    if (!axes.length) return variants[0] ?? null;
    return variants.find((v) => axes.every((a) => v.options[a.id] === selected[a.id])) ?? null;
  }, [axes, variants, selected]);

  // Is option `opt` of axis `axis` part of some real variant, given the other current selections?
  const possible = (axisId: string, optId: string) =>
    variants.some((v) => v.options[axisId] === optId && axes.every((a) => a.id === axisId || !selected[a.id] || v.options[a.id] === selected[a.id]));

  const choose = (axisId: string, optId: string) => {
    const next = { ...selected, [axisId]: optId };
    // if the combination doesn't exist, jump to the first real variant with this option
    if (!variants.some((v) => axes.every((a) => v.options[a.id] === next[a.id]))) {
      const fallback = variants.find((v) => v.options[axisId] === optId);
      if (fallback) { setSelected(fallback.options); setImageIndex(0); return; }
    }
    setSelected(next);
    setImageIndex(0);
  };

  const images = match?.images.length ? [...match.images, ...gallery] : gallery;
  const current = images[Math.min(imageIndex, Math.max(images.length - 1, 0))];
  const tierPrice = match?.tiers.filter((t) => qty >= t.min).sort((a, b) => b.min - a.min)[0]?.price ?? null;
  const unitPrice = product.priceMode === "fixed" ? (tierPrice ?? match?.price ?? null) : null;
  const canBuy = !!match && match.availability !== "discontinued";
  const label = (x: { label: string | null; value: string; label_ur: string | null }) => (lang === "ur" && x.label_ur ? x.label_ur : x.label ?? x.value);
  const variantLabel = match ? axes.map((a) => { const o = a.options.find((o) => o.id === match.options[a.id]); return o ? label(o) : null; }).filter(Boolean).join(", ") || match.name : null;

  const waMessage = `${getDictionary(lang).common.waGreeting}\n${product.name}${variantLabel ? ` (${variantLabel})` : ""}\nSKU: ${match?.sku ?? "-"}\n${getDictionary(lang).common.quantity}: ${qty}\n${pageUrl}`;
  const wa = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(waMessage)}` : null;

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      {/* Gallery with zoom */}
      <div>
        <div className="group relative aspect-square overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-card">
          {current ? (
            <a href={mediaUrl(current.storage_path)!} target="_blank" rel="noopener noreferrer" className="block h-full w-full cursor-zoom-in" aria-label={getDictionary(lang).common.openImage}>
              <Image src={mediaUrl(current.storage_path)!} alt={current.alt_text ?? product.name} fill priority sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-contain transition-transform duration-300 group-hover:scale-110" />
            </a>
          ) : (
            <ArtTile hint={artHint ?? product.name} label={product.name} />
          )}
        </div>
        {images.length > 1 && (
          <ul className="scroll-row mt-3 flex gap-2 overflow-x-auto pb-1">
            {images.map((m, i) => (
              <li key={`${m.id}-${i}`}>
                <button type="button" onClick={() => setImageIndex(i)} aria-label={`Image ${i + 1}`} aria-current={i === imageIndex}
                  className={cn("relative h-16 w-16 overflow-hidden rounded-card border-2 bg-surface", i === imageIndex ? "border-navy" : "border-transparent")}>
                  <Image src={mediaUrl(m.storage_path)!} alt="" fill sizes="64px" className="object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Options + actions */}
      <div className="flex flex-col gap-5 self-start rounded-[var(--radius-panel)] border border-border bg-surface p-5 shadow-card sm:p-7 lg:sticky lg:top-36">
        <div>
          {unitPrice !== null ? (
            <p className="flex flex-wrap items-baseline gap-3" aria-live="polite">
              <span className="text-3xl font-extrabold text-navy">{formatPKR(unitPrice, lang)}</span>
              {match?.compareAt && match.compareAt > unitPrice && <s className="text-lg text-muted">{formatPKR(match.compareAt, lang)}</s>}
              {match?.unit && <span className="text-sm text-muted">/ {lang === "ur" && match.unit.name_ur ? match.unit.name_ur : match.unit.name}</span>}
            </p>
          ) : (
            <p className="text-2xl font-extrabold text-navy" aria-live="polite">{labels.priceOnRequest}</p>
          )}
          {match && (
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span>{labels.sku}: <span className="font-mono text-foreground">{match.sku}</span></span>
              <span className={cn("font-semibold", match.availability === "in_stock" ? "text-success" : match.availability === "out_of_stock" ? "text-danger" : match.availability === "made_to_order" ? "text-sky-700" : "text-warning")}>
                {labels.availability[match.availability]}
              </span>
            </p>
          )}
        </div>

        {axes.map((a) => (
          <fieldset key={a.id}>
            <legend className="mb-2 text-sm font-bold">{lang === "ur" && a.name_ur ? a.name_ur : a.name}</legend>
            <div className="flex flex-wrap gap-2">
              {a.options.map((o) => {
                const isOn = selected[a.id] === o.id;
                const ok = possible(a.id, o.id);
                return (
                  <button key={o.id} type="button" onClick={() => choose(a.id, o.id)} aria-pressed={isOn}
                    title={ok ? undefined : labels.unavailableCombo}
                    className={cn("inline-flex min-h-11 items-center gap-2 rounded-card border-2 px-4 text-sm font-semibold transition-colors",
                      isOn ? "border-navy bg-navy text-[var(--brand-on-navy)]" : "border-border bg-surface hover:border-navy",
                      !ok && !isOn && "border-dashed text-muted line-through decoration-1")}>
                    {o.color_hex && <span className="h-4 w-4 rounded-full border border-black/20" style={{ background: o.color_hex }} aria-hidden />}
                    {label(o)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
        {!match && axes.length > 0 && <p role="alert" className="text-sm font-semibold text-danger">{labels.unavailableCombo}</p>}

        {match && match.tiers.length > 0 && product.priceMode === "fixed" && (
          <ul className="rounded-card border border-border bg-surface p-3 text-sm">
            {match.tiers.map((t) => <li key={t.min} className="flex justify-between"><span>{t.min}+</span><span className="font-semibold">{formatPKR(t.price, lang)}</span></li>)}
          </ul>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span id="qty-label" className="mb-1.5 block text-sm font-bold">{labels.quantity}</span>
            <div className="flex items-center rounded-card border border-border bg-surface" role="group" aria-labelledby="qty-label">
              <button type="button" className="h-11 w-11 text-xl" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={labels.decrease}>−</button>
              <input type="number" inputMode="numeric" min={1} max={100000} value={qty} aria-labelledby="qty-label"
                onChange={(e) => setQty(Math.max(1, Math.min(100000, Math.floor(Number(e.target.value) || 1))))}
                className="h-11 w-16 border-x border-border bg-transparent text-center font-semibold" />
              <button type="button" className="h-11 w-11 text-xl" onClick={() => setQty((q) => Math.min(100000, q + 1))} aria-label={labels.increase}>+</button>
            </div>
          </div>
          <Button size="lg" variant="accent" disabled={!canBuy} className="flex-1"
            onClick={() => {
              if (!match) return;
              add({
                variantId: match.id, productSlug: product.slug, productName: product.name, variantLabel,
                sku: match.sku, price: unitPrice, imagePath: current?.storage_path ?? null, quantity: qty,
                unit: match.unit ? match.unit.name : null,
              });
              setFlash(labels.added);
            }}>
            {labels.addToBasket}
          </Button>
        </div>
        <p role="status" aria-live="polite" className="min-h-5 text-sm font-semibold text-success">
          {flash && <>{flash} · <Link href={basketHref} className="underline">{labels.viewBasket}</Link></>}
        </p>
        <div className="flex flex-wrap gap-3">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-card bg-[#1f8f4e] px-4 font-bold text-white hover:opacity-90">
              {labels.whatsapp}
            </a>
          )}
          <ShareButton url={pageUrl} title={product.name} labels={{ share: labels.share, copied: labels.copied }} />
        </div>
      </div>
    </div>
  );
}

export function ShareButton({ url, title, labels }: { url: string; title: string; labels: { share: string; copied: string } }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="inline-flex h-11 items-center gap-2 rounded-card border border-border bg-surface px-4 font-semibold hover:bg-surface-muted"
      onClick={async () => {
        try {
          if (navigator.share) { await navigator.share({ title, url }); return; }
          await navigator.clipboard.writeText(url);
          setDone(true);
          setTimeout(() => setDone(false), 2500);
        } catch { /* user cancelled */ }
      }}>
      {done ? labels.copied : labels.share}
    </button>
  );
}

"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getDictionary, href } from "@/lib/i18n/config";
import { formatPKR, formatDate, formatQty } from "@/lib/utils/format";
import { mediaUrl } from "@/lib/media";
import {
  submitContact, submitCustomForm, submitEnquiryBasket, submitRepairRequest, submitSparePart, trackRepair,
  type ActionResult, type TrackingResult,
} from "@/features/public/actions";
import { newClientToken, useBasket, useHydrated } from "@/components/storefront/stores";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea, buttonClass } from "@/components/ui";

type Dict = ReturnType<typeof getDictionary>;

function errorText(t: Dict, r: ActionResult | null): string | null {
  if (!r || r.ok) return null;
  if (r.error === "rate") return t.form.errorRate;
  if (r.fieldErrors && Object.keys(r.fieldErrors).length) return t.form.fixErrors;
  return r.error && r.error !== "generic" ? r.error : t.form.errorGeneric;
}
const fe = (r: ActionResult | null, k: string) => (r && !r.ok ? r.fieldErrors?.[k] : undefined);
const aria = (r: ActionResult | null, k: string) => ({ "aria-invalid": fe(r, k) ? true : undefined, "aria-describedby": fe(r, k) ? `${k}-error` : undefined });

/** Shared name / phone / whatsapp / email / preferred contact block. */
function ContactFields({ t, r, compact }: { t: Dict; r: ActionResult | null; compact?: boolean }) {
  return (
    <>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label={t.form.name} htmlFor="name" required error={fe(r, "name")}>
          <Input id="name" name="name" autoComplete="name" required maxLength={120} {...aria(r, "name")} />
        </Field>
        <Field label={t.form.phone} htmlFor="phone" required error={fe(r, "phone")}>
          <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={25} dir="ltr" placeholder="03xx-xxxxxxx" {...aria(r, "phone")} />
        </Field>
        {!compact && (
          <Field label={t.form.whatsapp} htmlFor="whatsapp" error={fe(r, "whatsapp")}>
            <Input id="whatsapp" name="whatsapp" type="tel" inputMode="tel" maxLength={25} dir="ltr" />
          </Field>
        )}
        <Field label={t.form.email} htmlFor="email" error={fe(r, "email")}>
          <Input id="email" name="email" type="email" autoComplete="email" maxLength={200} dir="ltr" {...aria(r, "email")} />
        </Field>
      </div>
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-sm font-semibold">{t.form.preferredContact}</legend>
        <div className="flex flex-wrap gap-4">
          {(["phone", "whatsapp", "email"] as const).map((v) => (
            <label key={v} className="flex min-h-9 items-center gap-2 text-sm">
              <input type="radio" name="preferred_contact" value={v} defaultChecked={v === "whatsapp"} className="h-[18px] w-[18px] accent-[var(--brand-navy)]" />
              {v === "phone" ? t.form.phoneCall : v === "whatsapp" ? t.form.whatsappMsg : t.form.emailMsg}
            </label>
          ))}
        </div>
      </fieldset>
      {/* honeypot: hidden from people and assistive tech; bots fill it */}
      <div className="sr-only" aria-hidden="true">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
    </>
  );
}

/**
 * Idempotency token, created when the form is first submitted and kept for retries of the same form
 * (a double-click or a resubmit after an error cannot create a duplicate record).
 */
function ensureToken(e: React.FormEvent<HTMLFormElement>) {
  const el = e.currentTarget.elements.namedItem("client_token") as HTMLInputElement | null;
  if (el && !el.value) el.value = newClientToken();
}

function PhotosField({ t, r }: { t: Dict; r: ActionResult | null }) {
  return (
    <Field label={t.form.photos} htmlFor="photos" error={fe(r, "photos")}>
      <input id="photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple
        className="block w-full text-sm file:me-3 file:h-10 file:rounded-card file:border-0 file:bg-surface-muted file:px-4 file:font-semibold" />
    </Field>
  );
}

// ---------------------------------------------------------------------------
export function ContactForm({ lang }: { lang: string }) {
  const t = getDictionary(lang);
  const [state, action, pending] = useActionState(submitContact, null);
  if (state?.ok) return <Alert tone="success">{t.contact.success} {t.basket.reference}: <strong>{state.reference}</strong></Alert>;
  return (
    <form action={action} onSubmit={ensureToken} className="relative" noValidate>
      <input type="hidden" name="client_token" defaultValue="" />
      <input type="hidden" name="locale" value={lang} />
      {errorText(t, state) && <Alert tone="danger" className="mb-4">{errorText(t, state)}</Alert>}
      <ContactFields t={t} r={state} />
      <Field label={t.form.message} htmlFor="message" required error={fe(state, "message")}>
        <Textarea id="message" name="message" required maxLength={4000} rows={5} {...aria(state, "message")} />
      </Field>
      <Button type="submit" size="lg" loading={pending}>{pending ? t.form.submitting : t.form.submit}</Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
export function SparePartForm({ lang }: { lang: string }) {
  const t = getDictionary(lang);
  const [state, action, pending] = useActionState(submitSparePart, null);
  if (state?.ok) return <Alert tone="success">{t.spare.success} {t.basket.reference}: <strong>{state.reference}</strong></Alert>;
  return (
    <form action={action} onSubmit={ensureToken} className="relative" noValidate>
      <input type="hidden" name="client_token" defaultValue="" />
      <input type="hidden" name="locale" value={lang} />
      {errorText(t, state) && <Alert tone="danger" className="mb-4">{errorText(t, state)}</Alert>}
      <div className="grid gap-x-4 sm:grid-cols-3">
        <Field label={t.form.applianceType} htmlFor="appliance_type" required error={fe(state, "appliance_type")}>
          <Input id="appliance_type" name="appliance_type" required maxLength={80} placeholder={t.common.applianceExample} {...aria(state, "appliance_type")} />
        </Field>
        <Field label={t.form.applianceBrand} htmlFor="appliance_brand"><Input id="appliance_brand" name="appliance_brand" maxLength={80} /></Field>
        <Field label={t.form.modelNumber} htmlFor="model_number"><Input id="model_number" name="model_number" maxLength={80} dir="ltr" /></Field>
      </div>
      <Field label={t.form.description} htmlFor="message" required error={fe(state, "message")}>
        <Textarea id="message" name="message" required maxLength={4000} rows={4} {...aria(state, "message")} />
      </Field>
      <PhotosField t={t} r={state} />
      <ContactFields t={t} r={state} />
      <Button type="submit" size="lg" loading={pending}>{pending ? t.form.submitting : t.form.submit}</Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
export function RepairRequestForm({ lang, services, initialService }: {
  lang: string; services: { id: string; name: string; offers_shop_repair: boolean; offers_home_visit: boolean }[]; initialService?: string;
}) {
  const t = getDictionary(lang);
  const [state, action, pending] = useActionState(submitRepairRequest, null);
  const [serviceId, setServiceId] = useState(initialService ?? "");
  const svc = services.find((s) => s.id === serviceId);
  const allowShop = !svc || svc.offers_shop_repair;
  const allowHome = svc ? svc.offers_home_visit : services.some((s) => s.offers_home_visit);

  if (state?.ok) {
    const trackHref = state.token ? `${href(lang, "/track")}#ref=${encodeURIComponent(state.reference)}&code=${encodeURIComponent(state.token)}` : null;
    return (
      <div className="space-y-4">
        <Alert tone="success"><p className="text-base font-bold">{t.repair.success}</p><p className="mt-1">{t.basket.reference}: <strong className="font-mono">{state.reference}</strong></p></Alert>
        {trackHref && (
          <div className="rounded-card border border-border bg-surface p-5">
            <p className="font-bold">{t.repair.trackLink}</p>
            <p className="mt-1 text-sm text-muted">{t.repair.trackingInfo}</p>
            <p className="mt-3 text-sm">{t.repair.code}: <code className="break-all rounded bg-surface-muted px-1.5 py-0.5 font-mono" dir="ltr">{state.token}</code></p>
            <a href={trackHref} className={buttonClass("primary", "md", "mt-4")}>{t.repair.trackTitle}</a>
          </div>
        )}
      </div>
    );
  }
  return (
    <form action={action} onSubmit={ensureToken} className="relative" noValidate>
      <input type="hidden" name="client_token" defaultValue="" />
      <input type="hidden" name="locale" value={lang} />
      {errorText(t, state) && <Alert tone="danger" className="mb-4">{errorText(t, state)}</Alert>}
      {services.length > 0 && (
        <Field label={t.repair.service} htmlFor="service_id">
          <Select id="service_id" name="service_id" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            <option value="">{t.repair.anyService}</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      )}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label={t.form.applianceType} htmlFor="appliance_type" required error={fe(state, "appliance_type")}>
          <Input id="appliance_type" name="appliance_type" required maxLength={80} {...aria(state, "appliance_type")} />
        </Field>
        <Field label={t.form.applianceBrand} htmlFor="brand"><Input id="brand" name="brand" maxLength={80} /></Field>
        <Field label={t.form.modelNumber} htmlFor="model"><Input id="model" name="model" maxLength={80} dir="ltr" /></Field>
        <Field label={t.repair.serial} htmlFor="serial_number"><Input id="serial_number" name="serial_number" maxLength={80} dir="ltr" /></Field>
      </div>
      <Field label={t.repair.problem} htmlFor="problem_description" required error={fe(state, "problem_description")}>
        <Textarea id="problem_description" name="problem_description" required maxLength={4000} rows={4} {...aria(state, "problem_description")} />
      </Field>
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-sm font-semibold">{t.repair.mode}</legend>
        <div className="flex flex-wrap gap-4">
          {allowShop && <label className="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="service_mode" value="shop" defaultChecked className="h-[18px] w-[18px]" />{t.repair.shop}</label>}
          {allowHome && <label className="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="service_mode" value="home_visit" defaultChecked={!allowShop} className="h-[18px] w-[18px]" />{t.repair.home}</label>}
        </div>
      </fieldset>
      <PhotosField t={t} r={state} />
      <ContactFields t={t} r={state} />
      <div className="mb-5">
        <Checkbox name="privacy_consent" required label={t.form.consent} aria-invalid={fe(state, "privacy_consent") ? true : undefined} />
        {fe(state, "privacy_consent") && <p role="alert" className="mt-1 text-sm font-medium text-danger">{fe(state, "privacy_consent")}</p>}
      </div>
      <Alert tone="warning" className="mb-5">{t.repair.safety}</Alert>
      <Button type="submit" size="lg" loading={pending}>{pending ? t.form.submitting : t.form.submit}</Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
/**
 * Tracking. The code travels in the URL FRAGMENT (#code=…), which browsers never send to servers or
 * log in Referer headers; it is posted to the server only when the customer presses "Check".
 */
const subscribeHash = (cb: () => void) => { window.addEventListener("hashchange", cb); return () => window.removeEventListener("hashchange", cb); };

export function TrackForm({ lang }: { lang: string }) {
  const t = getDictionary(lang);
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const fromLink = useMemo(() => {
    const p = new URLSearchParams(hash.slice(1));
    const ref = p.get("ref"), code = p.get("code");
    return ref && code ? { ref, code } : null;
  }, [hash]);
  const [reference, setReference] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackingResult | null>(null);

  const report = (r: Awaited<ReturnType<typeof trackRepair>>) => {
    if (r.ok) { setResult(r.result); setError(null); }
    else { setResult(null); setError(r.error === "rate" ? t.form.errorRate : r.error === "notfound" ? t.repair.notFound : t.form.errorGeneric); }
  };
  const check = async (ref: string, c: string) => {
    setPending(true);
    report(await trackRepair({ reference: ref, code: c }));
    setPending(false);
  };

  // Arrived from the private tracking link: look the repair up once, then remove the code from the address bar.
  useEffect(() => {
    if (!fromLink) return;
    history.replaceState(null, "", window.location.pathname);
    trackRepair({ reference: fromLink.ref, code: fromLink.code }).then((r) => {
      setReference(fromLink.ref); setCode(fromLink.code); report(r);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromLink?.ref, fromLink?.code]);

  return (
    <div className="space-y-6">
      <form className="rounded-card border border-border bg-surface p-5" onSubmit={(e) => { e.preventDefault(); void check(reference, code); }}>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label={t.repair.reference} htmlFor="ref" required>
            <Input id="ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="RPR-2026-000123" required dir="ltr" autoComplete="off" />
          </Field>
          <Field label={t.repair.code} htmlFor="code" required>
            <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} required dir="ltr" autoComplete="off" type="password" />
          </Field>
        </div>
        <Button type="submit" loading={pending}>{t.repair.check}</Button>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      {result && <TrackingView r={result} t={t} lang={lang} />}
    </div>
  );
}

function TrackingView({ r, t, lang }: { r: TrackingResult; t: Dict; lang: string }) {
  return (
    <section aria-live="polite" className="space-y-5 rounded-card border border-border bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm text-muted">{r.reference}</p>
          <p className="text-lg font-bold">{[r.appliance_type, r.brand, r.model].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-end">
          <p className="text-sm text-muted">{t.repair.status}</p>
          <p className="text-xl font-extrabold text-navy">{t.repair.statuses[r.status] ?? r.status_label}</p>
        </div>
      </div>
      {r.estimated_completion && <p><strong>{t.repair.estimate}:</strong> {formatDate(r.estimated_completion, lang)}</p>}
      {r.customer_notes && <div><p className="font-bold">{t.repair.notes}</p><p className="whitespace-pre-line text-muted">{r.customer_notes}</p></div>}
      {r.collection_instructions && <Alert tone="success"><strong>{t.repair.collection}:</strong> {r.collection_instructions}</Alert>}
      {r.quotation && (
        <div>
          <p className="mb-2 font-bold">{t.repair.quotation}</p>
          <table className="w-full text-sm">
            <tbody>
              {r.quotation.items.map((i, k) => (
                <tr key={k} className="border-b border-border"><td className="py-1.5">{i.description} × {formatQty(i.quantity)}</td><td className="py-1.5 text-end">{formatPKR(i.line_total, lang)}</td></tr>
              ))}
              <tr className="border-b border-border"><td className="py-1.5">{t.repair.labour}</td><td className="py-1.5 text-end">{formatPKR(r.quotation.labour, lang)}</td></tr>
              <tr><td className="py-2 font-bold">{t.repair.total}</td><td className="py-2 text-end font-bold">{formatPKR(r.quotation.total, lang)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      <div>
        <p className="mb-2 font-bold">{t.repair.history}</p>
        <ol className="space-y-3 border-s-2 border-border ps-4">
          {r.history.map((h, k) => (
            <li key={k} className="relative">
              <span className="absolute -start-[1.45rem] top-1.5 h-3 w-3 rounded-full bg-navy" aria-hidden />
              <p className="font-semibold">{t.repair.statuses[h.status] ?? h.label}</p>
              <p className="text-xs text-muted">{formatDate(h.at, lang)}</p>
              {h.note && <p className="text-sm text-muted">{h.note}</p>}
            </li>
          ))}
        </ol>
      </div>
      <Alert tone="warning">{t.repair.safety}</Alert>
    </section>
  );
}

// ---------------------------------------------------------------------------
export function BasketView({ lang, whatsappNumber }: { lang: string; whatsappNumber: string | null }) {
  const t = getDictionary(lang);
  const { items, setQuantity, remove, clear } = useBasket();
  const hydrated = useHydrated();
  const tokenRef = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ActionResult<{ reference: string; duplicate: boolean }> | null>(null);
  const total = useMemo(() => items.reduce((s, i) => (i.price === null ? s : s + i.price * i.quantity), 0), [items]);
  const someUnpriced = items.some((i) => i.price === null);

  if (result?.ok) {
    return (
      <div className="space-y-4">
        <Alert tone="success"><p className="text-base font-bold">{t.basket.success}</p><p className="mt-1">{t.basket.reference}: <strong className="font-mono">{result.reference}</strong></p></Alert>
        <Link href={href(lang, "/products")} className={buttonClass("primary")}>{t.basket.continue}</Link>
      </div>
    );
  }
  if (!hydrated) {
    return <div className="h-48 animate-pulse rounded-[var(--radius-panel)] bg-surface-muted" aria-busy="true" />;
  }
  if (!items.length) {
    return (
      <div className="rounded-card border border-dashed border-border bg-surface p-10 text-center">
        <p className="text-lg font-bold">{t.basket.empty}</p>
        <p className="mt-1 text-muted">{t.basket.emptyHelp}</p>
        <Link href={href(lang, "/products")} className={buttonClass("primary", "md", "mt-5")}>{t.nav.products}</Link>
      </div>
    );
  }

  const waText = [
    "Assalam-o-Alaikum, I'd like a quotation for:",
    ...items.map((i) => `• ${i.productName}${i.variantLabel ? ` (${i.variantLabel})` : ""} — SKU ${i.sku} × ${i.quantity}`),
  ].join("\n");
  const wa = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(waText)}` : null;

  const submit = async (fd: FormData) => {
    setPending(true);
    const payload = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));
    const r = await submitEnquiryBasket({
      ...payload, client_token: (tokenRef.current ??= newClientToken()), locale: lang,
      items: items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
    });
    setPending(false);
    setResult(r);
    if (r.ok) { clear(); tokenRef.current = null; }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
      <div>
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {items.map((i) => (
            <li key={i.variantId} className="flex gap-4 p-4">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-card bg-surface-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.imagePath && <img src={mediaUrl(i.imagePath)!} alt="" className="h-full w-full object-cover" loading="lazy" />}
              </div>
              <div className="min-w-0 flex-1">
                <Link href={href(lang, `/products/${i.productSlug}`)} className="font-bold hover:text-navy">{i.productName}</Link>
                {i.variantLabel && <p className="text-sm text-muted">{i.variantLabel}</p>}
                <p className="font-mono text-xs text-muted">{i.sku}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <label className="sr-only" htmlFor={`q-${i.variantId}`}>{t.product.quantity}</label>
                  <input id={`q-${i.variantId}`} type="number" min={1} max={100000} value={i.quantity}
                    onChange={(e) => setQuantity(i.variantId, Math.floor(Number(e.target.value) || 1))}
                    className="h-10 w-24 rounded-card border border-border bg-surface px-2 text-center" />
                  <span className="text-sm font-semibold">{i.price === null ? t.product.priceOnRequest : formatPKR(i.price * i.quantity, lang)}</span>
                  <button type="button" onClick={() => remove(i.variantId)} className="text-sm font-semibold text-danger hover:underline">{t.basket.remove}</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={clear} className="text-sm font-semibold text-muted hover:text-danger">{t.basket.clear}</button>
          {total > 0 && <p className="text-lg"><span className="text-muted">{t.basket.estimated}:</span> <strong>{formatPKR(total, lang)}</strong>{someUnpriced && " +"}</p>}
        </div>
        <p className="mt-2 text-sm text-muted">{t.basket.estimateNote}</p>
      </div>
      <form action={submit} className="relative h-fit rounded-card border border-border bg-surface p-5" noValidate>
        <h2 className="mb-4 text-lg font-extrabold">{t.basket.yourDetails}</h2>
        {errorText(t, result) && <Alert tone="danger" className="mb-4">{errorText(t, result)}</Alert>}
        <ContactFields t={t} r={result} compact />
        <Field label={t.form.message} htmlFor="message"><Textarea id="message" name="message" maxLength={2000} rows={3} /></Field>
        <Button type="submit" variant="accent" size="lg" className="w-full" loading={pending}>{pending ? t.basket.sending : t.basket.submit}</Button>
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="mt-3 flex h-11 items-center justify-center rounded-card bg-[#1f8f4e] font-semibold text-white hover:opacity-90">{t.basket.sendWhatsapp}</a>}
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
type CustomField = { key: string; type: string; label: string; label_ur: string | null; description: string | null; placeholder: string | null; is_required: boolean; options: unknown };

export function CustomForm({ lang, formKey, fields, successMessage }: { lang: string; formKey: string; fields: CustomField[]; successMessage: string }) {
  const t = getDictionary(lang);
  const [state, action, pending] = useActionState(submitCustomForm.bind(null, formKey), null);
  if (state?.ok) return <Alert tone="success">{successMessage}</Alert>;
  const label = (f: CustomField) => (lang === "ur" && f.label_ur ? f.label_ur : f.label);
  const opts = (f: CustomField) => (Array.isArray(f.options) ? f.options : []).map((o) => (typeof o === "string" ? { value: o, label: o } : o as { value: string; label: string }));
  return (
    <form action={action} onSubmit={ensureToken} className="relative" noValidate>
      <input type="hidden" name="client_token" defaultValue="" />
      <input type="hidden" name="locale" value={lang} />
      <div className="sr-only" aria-hidden="true"><input type="text" name="website" tabIndex={-1} autoComplete="off" /></div>
      {errorText(t, state) && <Alert tone="danger" className="mb-4">{errorText(t, state)}</Alert>}
      {fields.filter((f) => f.type !== "file").map((f) => {
        const id = `f-${f.key}`;
        const common = { id, name: f.key, required: f.is_required, placeholder: f.placeholder ?? undefined, ...aria(state, f.key) };
        if (f.type === "consent") return <div key={f.key} className="mb-4"><Checkbox {...common} label={label(f)} /></div>;
        return (
          <Field key={f.key} label={label(f)} htmlFor={id} required={f.is_required} help={f.description} error={fe(state, f.key)}>
            {f.type === "textarea" ? <Textarea {...common} maxLength={4000} />
              : f.type === "select" ? <Select {...common}><option value="">—</option>{opts(f).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
              : f.type === "radio" || f.type === "checkbox" ? (
                <div className="flex flex-wrap gap-4">{opts(f).map((o) => (
                  <label key={o.value} className="flex items-center gap-2 text-sm"><input type={f.type} name={f.key} value={o.value} className="h-[18px] w-[18px]" />{o.label}</label>
                ))}</div>
              ) : <Input {...common} type={f.type === "phone" ? "tel" : ["email", "number", "date"].includes(f.type) ? f.type : "text"} maxLength={400} />}
          </Field>
        );
      })}
      <Button type="submit" size="lg" loading={pending}>{pending ? t.form.submitting : t.form.submit}</Button>
    </form>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveSettings } from "@/features/admin/settings-actions";
import { days, dayLabels, type BusinessSettings, type SiteSettings } from "@/lib/settings/schema";
import { Alert, Button, Checkbox, Field, Input, Textarea } from "@/components/ui";
import { MediaField, type PickedMedia } from "@/components/admin/fields";
import { Panel } from "@/components/admin/page";

export function SettingsForm({ business, site, previews }: { business: BusinessSettings; site: SiteSettings; previews: Record<string, PickedMedia> }) {
  const router = useRouter();
  const [b, setB] = useState<BusinessSettings>(business);
  const [s, setS] = useState<SiteSettings>(site);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const setBV = <K extends keyof BusinessSettings>(k: K, v: BusinessSettings[K]) => setB((c) => ({ ...c, [k]: v }));
  const setSV = <K extends keyof SiteSettings>(k: K, v: SiteSettings[K]) => setS((c) => ({ ...c, [k]: v }));

  const text = (label: string, k: keyof BusinessSettings, opts: { help?: string; type?: string; dir?: "rtl"; area?: boolean } = {}) => (
    <Field label={label} htmlFor={`b-${String(k)}`} help={opts.help} error={errors[String(k)]}>
      {opts.area
        ? <Textarea id={`b-${String(k)}`} dir={opts.dir} value={String(b[k] ?? "")} onChange={(e) => setBV(k, e.target.value as never)} />
        : <Input id={`b-${String(k)}`} type={opts.type ?? "text"} dir={opts.dir} value={String(b[k] ?? "")} onChange={(e) => setBV(k, e.target.value as never)} />}
    </Field>
  );
  const sText = (label: string, k: keyof SiteSettings, opts: { help?: string; dir?: "rtl"; area?: boolean } = {}) => (
    <Field label={label} htmlFor={`s-${String(k)}`} help={opts.help} error={errors[String(k)]}>
      {opts.area
        ? <Textarea id={`s-${String(k)}`} dir={opts.dir} value={String(s[k] ?? "")} onChange={(e) => setSV(k, e.target.value as never)} />
        : <Input id={`s-${String(k)}`} dir={opts.dir} value={String(s[k] ?? "")} onChange={(e) => setSV(k, e.target.value as never)} />}
    </Field>
  );

  const hours = (d: (typeof days)[number]) => b.opening_hours.find((h) => h.day === d);
  const setHours = (d: (typeof days)[number], patch: Partial<{ open: string; close: string; closed: boolean }> | null) => {
    const rest = b.opening_hours.filter((h) => h.day !== d);
    if (patch === null) { setBV("opening_hours", rest); return; }
    const cur = hours(d) ?? { day: d, closed: false, open: "09:00", close: "21:00" };
    setBV("opening_hours", [...rest, { ...cur, ...patch }]);
  };

  return (
    <form noValidate onSubmit={(e) => {
      e.preventDefault();
      setMsg(null);
      start(async () => {
        const r = await saveSettings({ business: b, site: s });
        if (!r.ok) { setErrors(r.fieldErrors ?? {}); setMsg({ tone: "danger", text: r.error }); return; }
        setErrors({}); setMsg({ tone: "success", text: "Settings saved. The website updates immediately." }); router.refresh();
      });
    }}>
      <Alert tone="info" className="mb-5">Only enter real, verified information. Anything left empty is hidden on the website.</Alert>
      {msg && <Alert tone={msg.tone} className="mb-5">{msg.text}</Alert>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Business">
          {text("Business name", "name")}
          {text("Business name (Urdu)", "name_ur", { dir: "rtl" })}
          {text("Tagline", "tagline", { help: "Short line under the name" })}
          {text("Tagline (Urdu)", "tagline_ur", { dir: "rtl" })}
          {text("About the business", "description", { area: true })}
          {text("About the business (Urdu)", "description_ur", { area: true, dir: "rtl" })}
          <Field label="Logo" htmlFor="logo"><MediaField id="logo" value={b.logo_media_id ?? null} preview={b.logo_media_id ? previews[b.logo_media_id] : null} onChange={(v) => setBV("logo_media_id", v ?? undefined)} folder="branding" /></Field>
          <Field label="Logo height (pixels)" htmlFor="b-logo_height"><Input id="b-logo_height" type="number" min={24} max={96} value={b.logo_height} onChange={(e) => setBV("logo_height", Number(e.target.value))} /></Field>
          <Field label="Favicon (square image)" htmlFor="favicon"><MediaField id="favicon" value={b.favicon_media_id ?? null} preview={b.favicon_media_id ? previews[b.favicon_media_id] : null} onChange={(v) => setBV("favicon_media_id", v ?? undefined)} folder="branding" /></Field>
        </Panel>
        <Panel title="Contact & location">
          {text("Phone number", "phone", { type: "tel", help: "e.g. 0300-1234567" })}
          {text("Second phone (optional)", "phone_secondary", { type: "tel" })}
          {text("WhatsApp number", "whatsapp", { type: "tel", help: "Enables WhatsApp buttons. Leave empty to hide them." })}
          {text("Email", "email", { type: "email" })}
          {text("Address", "address", { area: true })}
          {text("Address (Urdu)", "address_ur", { area: true, dir: "rtl" })}
          {text("City", "city")}
          {text("Google Maps link", "maps_url", { help: "https://maps.app.goo.gl/… — shows a 'Get directions' button" })}
          {text("Google Business Profile link", "google_business_url")}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitude (verified)" htmlFor="b-lat" error={errors.latitude}><Input id="b-lat" inputMode="decimal" value={b.latitude ?? ""} onChange={(e) => setBV("latitude", e.target.value === "" ? undefined : (e.target.value as unknown as number))} /></Field>
            <Field label="Longitude (verified)" htmlFor="b-lng" error={errors.longitude}><Input id="b-lng" inputMode="decimal" value={b.longitude ?? ""} onChange={(e) => setBV("longitude", e.target.value === "" ? undefined : (e.target.value as unknown as number))} /></Field>
          </div>
        </Panel>
        <Panel title="Opening hours">
          <p className="mb-3 text-sm text-muted">Leave a day unset to hide it.</p>
          <ul className="space-y-2">
            {days.map((d) => {
              const h = hours(d);
              return (
                <li key={d} className="flex flex-wrap items-center gap-2">
                  <span className="w-24 text-sm font-semibold">{dayLabels[d]}</span>
                  {!h ? <Button type="button" size="sm" variant="outline" onClick={() => setHours(d, {})}>Set hours</Button> : (
                    <>
                      <Checkbox label="Closed" checked={h.closed} onChange={(e) => setHours(d, { closed: e.target.checked })} />
                      {!h.closed && <>
                        <Input type="time" aria-label={`${dayLabels[d]} opens`} className="h-9 w-28" value={h.open ?? ""} onChange={(e) => setHours(d, { open: e.target.value })} />
                        <span>–</span>
                        <Input type="time" aria-label={`${dayLabels[d]} closes`} className="h-9 w-28" value={h.close ?? ""} onChange={(e) => setHours(d, { close: e.target.value })} />
                      </>}
                      <Button type="button" size="sm" variant="ghost" onClick={() => setHours(d, null)}>Clear</Button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {errors.opening_hours && <p role="alert" className="mt-2 text-sm text-danger">{errors.opening_hours}</p>}
        </Panel>
        <Panel title="Social media">
          {(["facebook", "instagram", "youtube", "tiktok"] as const).map((k) => (
            <Field key={k} label={k[0].toUpperCase() + k.slice(1)} htmlFor={`soc-${k}`} error={errors[`social.${k}`]}>
              <Input id={`soc-${k}`} placeholder="https://…" value={b.social[k] ?? ""} onChange={(e) => setBV("social", { ...b.social, [k]: e.target.value })} />
            </Field>
          ))}
        </Panel>
        <Panel title="Website">
          <Checkbox className="mb-3" label="Show announcement bar" checked={s.announcement_enabled} onChange={(e) => setSV("announcement_enabled", e.target.checked)} />
          {sText("Announcement text", "announcement_text")}
          {sText("Announcement text (Urdu)", "announcement_text_ur", { dir: "rtl" })}
          {sText("Announcement link", "announcement_link", { help: "/page or https://…" })}
          <Checkbox className="mb-3" label="Show floating WhatsApp button" checked={s.whatsapp_button_enabled} onChange={(e) => setSV("whatsapp_button_enabled", e.target.checked)} />
          {sText("Default WhatsApp message", "whatsapp_default_message")}
          {sText("Repair collection instructions", "repair_collection_instructions", { area: true, help: "Default text for customers when a repair is ready" })}
          <Checkbox className="mb-3" label="Allow search engines (Google) to index the website" checked={s.search_engine_visible} onChange={(e) => setSV("search_engine_visible", e.target.checked)} />
          <Checkbox className="mb-1" label="Maintenance mode (hide the website from visitors)" checked={s.maintenance_mode} onChange={(e) => setSV("maintenance_mode", e.target.checked)} />
          <Checkbox className="mt-3" label="Hide the 'Getting started' checklist" checked={s.onboarding_completed} onChange={(e) => setSV("onboarding_completed", e.target.checked)} />
        </Panel>
        <Panel title="Footer & search engines">
          {sText("Footer text", "footer_about", { area: true })}
          {sText("Footer text (Urdu)", "footer_about_ur", { area: true, dir: "rtl" })}
          {sText("Copyright line", "footer_copyright")}
          <Field label="Footer column titles (comma separated)" htmlFor="s-cols" help="Titles for footer menus 1–3 (edit links in Menus)">
            <Input id="s-cols" value={s.footer_column_titles.join(", ")} onChange={(e) => setSV("footer_column_titles", e.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 3))} />
          </Field>
          <Field label="Footer column titles (Urdu, comma separated)" htmlFor="s-cols-ur" help="Same order as the English titles">
            <Input id="s-cols-ur" dir="rtl" value={s.footer_column_titles_ur.join(", ")} onChange={(e) => setSV("footer_column_titles_ur", e.target.value.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 3))} />
          </Field>
          {sText("Default page title (SEO)", "seo_title")}
          {sText("Default description (SEO)", "seo_description", { area: true })}
          <Field label="Default social sharing image" htmlFor="og"><MediaField id="og" value={s.seo_og_media_id ?? null} preview={s.seo_og_media_id ? previews[s.seo_og_media_id] : null} onChange={(v) => setSV("seo_og_media_id", v ?? undefined)} folder="branding" /></Field>
        </Panel>
      </div>
      <div className="sticky bottom-0 mt-6 flex justify-end border-t border-border bg-background/95 py-4 backdrop-blur">
        <Button type="submit" size="lg" loading={pending}>Save settings</Button>
      </div>
    </form>
  );
}

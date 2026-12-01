"use client";

import { useMemo, useState, useTransition } from "react";
import { saveTheme } from "@/features/admin/settings-actions";
import { contrastRatio, onColor, themeSchema, type ThemeSettings } from "@/lib/settings/schema";
import { formatDateTime } from "@/lib/utils/format";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { Panel } from "@/components/admin/page";

const defaults = themeSchema.parse({});

export function ThemeEditor({ initial, publishedAt }: { initial: ThemeSettings; publishedAt: string | null }) {
  const [t, setT] = useState<ThemeSettings>(initial);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof ThemeSettings>(k: K, v: ThemeSettings[K]) => setT((c) => ({ ...c, [k]: v }));

  const warnings = useMemo(() => {
    const w: string[] = [];
    const valid = (h: string) => /^#[0-9a-f]{6}$/i.test(h);
    if (valid(t.text) && valid(t.background) && contrastRatio(t.text, t.background) < 4.5) w.push("Text colour does not have enough contrast with the background (needs 4.5:1). Older customers may struggle to read it.");
    if (valid(t.text) && valid(t.surface) && contrastRatio(t.text, t.surface) < 4.5) w.push("Text colour does not have enough contrast on cards.");
    return w;
  }, [t]);

  const color = (k: "primary" | "accent" | "background" | "surface" | "text", label: string) => (
    <Field label={label} htmlFor={`c-${k}`}>
      <div className="flex gap-2">
        <input type="color" aria-label={`${label} picker`} value={/^#[0-9a-f]{6}$/i.test(t[k]) ? t[k] : "#000000"} onChange={(e) => set(k, e.target.value.toUpperCase())} className="h-11 w-14 cursor-pointer rounded-card border border-border" />
        <Input id={`c-${k}`} value={t[k]} onChange={(e) => set(k, e.target.value)} maxLength={7} className="font-mono" />
      </div>
    </Field>
  );
  const select = <K extends keyof ThemeSettings>(k: K, label: string, opts: [string, string][]) => (
    <Field label={label} htmlFor={`t-${String(k)}`}>
      <Select id={`t-${String(k)}`} value={String(t[k])} onChange={(e) => set(k, e.target.value as ThemeSettings[K])}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
    </Field>
  );
  const save = (publish: boolean) => {
    setMsg(null);
    start(async () => {
      const r = await saveTheme(t, publish);
      setMsg(r.ok ? { tone: "success", text: publish ? "Theme published. Visitors see it now." : "Draft saved (not yet visible to visitors)." } : { tone: "danger", text: r.error });
    });
  };
  const fg = (bg: string) => (/^#[0-9a-f]{6}$/i.test(bg) ? onColor(bg) : "#fff");

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
      <div className="space-y-6">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {warnings.map((w) => <Alert key={w} tone="warning">{w}</Alert>)}
        <Panel title="Colours">
          <div className="grid gap-x-4 sm:grid-cols-2">
            {color("primary", "Primary (header, buttons)")}
            {color("accent", "Accent (highlights)")}
            {color("background", "Page background")}
            {color("surface", "Cards")}
            {color("text", "Text")}
          </div>
        </Panel>
        <Panel title="Typography & layout">
          <div className="grid gap-x-4 sm:grid-cols-2">
            {select("heading_font", "Heading font", [["manrope", "Manrope"], ["inter", "Inter"], ["system", "System"]])}
            {select("body_font", "Body font", [["inter", "Inter"], ["manrope", "Manrope"], ["system", "System"]])}
            {select("font_scale", "Text size", [["sm", "Small"], ["md", "Normal"], ["lg", "Large (easier to read)"]])}
            {select("container", "Page width", [["1120", "Narrow"], ["1280", "Normal"], ["1440", "Wide"]])}
            {select("image_ratio", "Product image shape", [["square", "Square"], ["4:3", "Landscape 4:3"], ["3:4", "Portrait 3:4"]])}
            {select("card_style", "Card style", [["shadow", "Shadow"], ["border", "Border"], ["flat", "Flat"]])}
            {select("section_spacing", "Section spacing", [["compact", "Compact"], ["comfortable", "Comfortable"], ["spacious", "Spacious"]])}
            <Field label="Corner roundness (px)" htmlFor="t-radius"><Input id="t-radius" type="number" min={0} max={24} value={t.radius} onChange={(e) => set("radius", Number(e.target.value))} /></Field>
          </div>
        </Panel>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" loading={pending} onClick={() => save(false)}>Save draft</Button>
          <Button type="button" loading={pending} onClick={() => save(true)}>Publish theme</Button>
          <Button type="button" variant="ghost" onClick={() => setT(defaults)}>Reset to default</Button>
        </div>
        {publishedAt && <p className="text-xs text-muted">Last published {formatDateTime(publishedAt)}</p>}
      </div>
      <Panel title="Live preview" className="h-fit xl:sticky xl:top-20">
        <div className="overflow-hidden border border-border" style={{ background: t.background, color: t.text, borderRadius: t.radius }}>
          <div className="px-4 py-3 font-bold" style={{ background: t.primary, color: fg(t.primary) }}>Babar Sheikh Hardware</div>
          <div className="space-y-3 p-4">
            <p className="text-lg font-extrabold" style={{ color: t.primary }}>Gas Stoves</p>
            <div className="p-3" style={{ background: t.surface, borderRadius: t.radius, boxShadow: t.card_style === "shadow" ? "0 4px 12px rgb(0 0 0 / .08)" : undefined, border: t.card_style === "border" ? "1px solid #d8dee6" : undefined }}>
              <div className="mb-2 bg-black/10" style={{ aspectRatio: { square: "1/1", "4:3": "4/3", "3:4": "3/4" }[t.image_ratio], borderRadius: t.radius / 2 }} />
              <p className="font-semibold">Sample product</p>
              <p className="font-extrabold" style={{ color: t.primary }}>Rs 12,500</p>
            </div>
            <div className="flex gap-2">
              <span className="px-3 py-2 text-sm font-semibold" style={{ background: t.primary, color: fg(t.primary), borderRadius: t.radius }}>Primary</span>
              <span className="px-3 py-2 text-sm font-semibold" style={{ background: t.accent, color: fg(t.accent), borderRadius: t.radius }}>Accent</span>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

import { z } from "zod";

/**
 * Owner-editable settings. Every field is optional: anything not configured is simply hidden on the
 * public site (no invented phone numbers, hours, addresses or claims).
 */

const optStr = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)");

export const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const dayLabels: Record<(typeof days)[number], string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
};

export const openingHoursSchema = z
  .array(
    z.object({
      day: z.enum(days),
      closed: z.boolean().default(false),
      open: hhmm.optional(),
      close: hhmm.optional(),
    }),
  )
  .max(7)
  .default([]);

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => !v || /^https:\/\/[^\s<>"']+$/i.test(v), "Must be an https:// link");

export const businessSchema = z.object({
  name: z.string().trim().min(1).max(120).default("Babar Sheikh Hardware"),
  name_ur: optStr(120),
  tagline: optStr(200),
  tagline_ur: optStr(200),
  description: optStr(1500),
  description_ur: optStr(1500),
  phone: optStr(30),
  phone_secondary: optStr(30),
  whatsapp: optStr(30),
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Invalid email"),
  address: optStr(300),
  address_ur: optStr(300),
  city: z.string().trim().max(80).default("Lahore"),
  maps_url: httpsUrl,
  google_business_url: httpsUrl,
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  opening_hours: openingHoursSchema,
  social: z
    .object({ facebook: httpsUrl, instagram: httpsUrl, youtube: httpsUrl, tiktok: httpsUrl })
    .prefault({}),
  logo_media_id: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  favicon_media_id: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  logo_height: z.coerce.number().int().min(24).max(96).default(44),
});
export type BusinessSettings = z.infer<typeof businessSchema>;

export const siteSchema = z.object({
  announcement_enabled: z.boolean().default(false),
  announcement_text: optStr(200),
  announcement_text_ur: optStr(200),
  announcement_link: optStr(300),
  whatsapp_button_enabled: z.boolean().default(true),
  whatsapp_default_message: z.string().trim().max(300).default("Assalam-o-Alaikum, I have a question about your products."),
  maintenance_mode: z.boolean().default(false),
  search_engine_visible: z.boolean().default(true),
  footer_about: optStr(600),
  footer_about_ur: optStr(600),
  footer_copyright: optStr(200),
  footer_column_titles: z.array(z.string().max(60)).max(3).default([]),
  footer_column_titles_ur: z.array(z.string().max(60)).max(3).default([]),
  seo_title: optStr(120),
  seo_description: optStr(320),
  seo_og_media_id: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  repair_collection_instructions: optStr(600),
  onboarding_completed: z.boolean().default(false),
});
export type SiteSettings = z.infer<typeof siteSchema>;

export function parseBusiness(v: unknown): BusinessSettings {
  const r = businessSchema.safeParse(v ?? {});
  return r.success ? r.data : businessSchema.parse({});
}
export function parseSite(v: unknown): SiteSettings {
  const r = siteSchema.safeParse(v ?? {});
  return r.success ? r.data : siteSchema.parse({});
}

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex colour like #F97316");

export const fontOptions = ["manrope", "inter", "system"] as const;
export const themeSchema = z.object({
  primary: hex.default("#142334"),
  accent: hex.default("#F97316"),
  background: hex.default("#F5F7FA"),
  surface: hex.default("#FFFFFF"),
  text: hex.default("#111827"),
  radius: z.coerce.number().min(0).max(24).default(12),
  heading_font: z.enum(fontOptions).default("manrope"),
  body_font: z.enum(fontOptions).default("inter"),
  font_scale: z.enum(["sm", "md", "lg"]).default("md"),
  container: z.enum(["1120", "1280", "1440"]).default("1280"),
  image_ratio: z.enum(["square", "4:3", "3:4"]).default("square"),
  card_style: z.enum(["shadow", "border", "flat"]).default("shadow"),
  section_spacing: z.enum(["compact", "comfortable", "spacious"]).default("comfortable"),
  header_layout: z.enum(["classic", "centered"]).default("classic"),
});
export type ThemeSettings = z.infer<typeof themeSchema>;

export function parseTheme(v: unknown): ThemeSettings {
  const r = themeSchema.safeParse(v ?? {});
  return r.success ? r.data : themeSchema.parse({});
}

/** WCAG relative luminance contrast ratio between two hex colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) =>
      v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Text colour (white/near-black) with the best contrast on a background. */
export function onColor(bg: string): string {
  return contrastRatio(bg, "#FFFFFF") >= contrastRatio(bg, "#111827") ? "#FFFFFF" : "#111827";
}

/** Darken a hex colour until it reaches the target contrast against white (for accessible links). */
export function ensureContrastOnWhite(color: string, target = 4.5): string {
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < 40 && contrastRatio(toHex(r, g, b), "#FFFFFF") < target; i++) {
    r = Math.floor(r * 0.92);
    g = Math.floor(g * 0.92);
    b = Math.floor(b * 0.92);
  }
  return toHex(r, g, b);
}
const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");

/** Theme -> CSS custom properties. Only validated values ever reach this string (no CSS injection). */
export function themeToCss(t: ThemeSettings): string {
  const fonts: Record<string, string> = {
    manrope: "var(--font-manrope)",
    inter: "var(--font-inter)",
    system: "system-ui",
  };
  const scale = { sm: "15px", md: "16px", lg: "17.5px" }[t.font_scale];
  const spacing = { compact: "2.5rem", comfortable: "4rem", spacious: "5.5rem" }[t.section_spacing];
  const vars: Record<string, string> = {
    "--brand-navy": t.primary,
    "--brand-on-navy": onColor(t.primary),
    "--brand-orange": t.accent,
    "--brand-on-orange": onColor(t.accent),
    "--brand-orange-strong": ensureContrastOnWhite(t.accent),
    "--background": t.background,
    "--surface": t.surface,
    "--foreground": t.text,
    "--radius": `${t.radius}px`,
    "--container-max": `${t.container}px`,
    "--section-space": spacing,
    "--font-heading-choice": fonts[t.heading_font],
    "--font-body-choice": fonts[t.body_font],
    "--base-font-size": scale,
    "--image-ratio": { square: "1 / 1", "4:3": "4 / 3", "3:4": "3 / 4" }[t.image_ratio],
    "--shadow-card": t.card_style === "shadow" ? "0 1px 2px rgb(15 23 42 / 0.05), 0 8px 24px -12px rgb(15 23 42 / 0.18)" : "none",
    "--border": t.card_style === "flat" ? "transparent" : "#d8dee6",
  };
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;
}

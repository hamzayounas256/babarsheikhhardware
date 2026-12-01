import { z } from "zod";
import { isSafeLink } from "@/lib/utils/links";

/**
 * Section registry: the single source of truth for page-builder sections.
 * Each definition drives (1) Zod validation, (2) the generated admin form, (3) the public renderer.
 * Only these types exist; the database enforces the same list. No arbitrary HTML/JS sections.
 */

export type FieldType =
  | "text" | "textarea" | "html" | "url" | "media" | "number" | "select" | "boolean" | "list"
  | "products" | "categories" | "brands" | "services" | "gallery" | "category" | "brand";

export interface Field {
  name: string;
  label: string;
  type: FieldType;
  /** also stores `${name}_ur` for Urdu */
  translatable?: boolean;
  options?: { value: string; label: string }[];
  fields?: Field[];
  help?: string;
  min?: number;
  max?: number;
  default?: unknown;
  required?: boolean;
}

export interface SectionDef {
  type: SectionType;
  label: string;
  description: string;
  fields: Field[];
}

export const sectionTypes = [
  "hero_banner", "hero_slider", "announcement_bar", "category_grid", "category_carousel", "product_grid",
  "product_carousel", "featured_products", "new_arrivals", "promo_banner", "image_text", "rich_text", "video",
  "service_cards", "brand_showcase", "testimonials", "faqs", "image_gallery", "store_info", "contact_info",
  "contact_form", "repair_cta", "general_cta", "blog_articles", "business_highlights", "divider", "spacer",
] as const;
export type SectionType = (typeof sectionTypes)[number];

const title: Field = { name: "title", label: "Heading", type: "text", translatable: true };
const subtitle: Field = { name: "subtitle", label: "Sub-heading", type: "textarea", translatable: true };
const limit = (d = 8, max = 24): Field => ({ name: "limit", label: "Number of items", type: "number", min: 1, max, default: d });

/** Layout options shared by every section. */
export const layoutFields: Field[] = [
  {
    name: "background", label: "Background", type: "select", default: "default",
    options: [
      { value: "default", label: "Page background" }, { value: "surface", label: "White" },
      { value: "muted", label: "Light grey" }, { value: "primary", label: "Brand (dark)" }, { value: "accent", label: "Accent" },
    ],
  },
  {
    name: "spacing", label: "Vertical spacing", type: "select", default: "md",
    options: [{ value: "none", label: "None" }, { value: "sm", label: "Small" }, { value: "md", label: "Medium" }, { value: "lg", label: "Large" }],
  },
  { name: "columns_mobile", label: "Columns on mobile", type: "number", min: 1, max: 2, default: 2 },
  { name: "columns_tablet", label: "Columns on tablet", type: "number", min: 1, max: 4, default: 3 },
  { name: "columns_desktop", label: "Columns on desktop", type: "number", min: 1, max: 6, default: 4 },
  { name: "anchor", label: "Anchor id (optional, for #links)", type: "text", max: 40 },
];

const productSource: Field[] = [
  title,
  {
    name: "source", label: "Products to show", type: "select", default: "featured",
    options: [
      { value: "featured", label: "Featured products" }, { value: "new", label: "New arrivals" },
      { value: "category", label: "From a category" }, { value: "brand", label: "From a brand" },
      { value: "manual", label: "Pick products manually" },
    ],
  },
  { name: "product_ids", label: "Products (manual)", type: "products" },
  { name: "category_id", label: "Category", type: "category" },
  { name: "brand_id", label: "Brand", type: "brand" },
  {
    name: "sort", label: "Order", type: "select", default: "newest",
    options: [{ value: "newest", label: "Newest" }, { value: "price_asc", label: "Price low→high" }, { value: "price_desc", label: "Price high→low" }, { value: "name", label: "Name" }],
  },
  limit(8),
];

const categorySource: Field[] = [
  title,
  { name: "source", label: "Categories", type: "select", default: "top_level", options: [{ value: "top_level", label: "All top-level categories" }, { value: "manual", label: "Pick manually" }] },
  { name: "category_ids", label: "Categories (manual)", type: "categories" },
  limit(8),
];

const cta = (prefix: string, label: string): Field[] => [
  { name: `${prefix}_label`, label: `${label} label`, type: "text", translatable: true },
  { name: `${prefix}_link`, label: `${label} link`, type: "url" },
];

export const sectionDefs: Record<SectionType, SectionDef> = {
  hero_banner: {
    type: "hero_banner", label: "Hero banner", description: "Large heading with image and buttons",
    fields: [title, subtitle, { name: "image", label: "Background image", type: "media" },
      { name: "align", label: "Text alignment", type: "select", default: "left", options: [{ value: "left", label: "Left" }, { value: "center", label: "Centre" }] },
      { name: "overlay", label: "Image darkening (0-80%)", type: "number", min: 0, max: 80, default: 45 },
      ...cta("cta", "Main button"), ...cta("secondary", "Second button")],
  },
  hero_slider: {
    type: "hero_slider", label: "Hero slider", description: "Rotating banners",
    fields: [
      { name: "slides", label: "Slides", type: "list", max: 6, fields: [title, subtitle, { name: "image", label: "Image", type: "media" }, ...cta("cta", "Button")] },
      { name: "interval", label: "Seconds per slide", type: "number", min: 3, max: 20, default: 6 },
    ],
  },
  announcement_bar: {
    type: "announcement_bar", label: "Announcement bar", description: "Thin strip of text",
    fields: [{ name: "text", label: "Text", type: "text", translatable: true, required: true }, { name: "link", label: "Link", type: "url" }],
  },
  category_grid: { type: "category_grid", label: "Category grid", description: "Grid of categories", fields: categorySource },
  category_carousel: { type: "category_carousel", label: "Category carousel", description: "Scrolling row of categories", fields: categorySource },
  product_grid: { type: "product_grid", label: "Product grid", description: "Grid of products", fields: productSource },
  product_carousel: { type: "product_carousel", label: "Product carousel", description: "Scrolling row of products", fields: productSource },
  featured_products: { type: "featured_products", label: "Featured products", description: "Products marked as featured", fields: [title, limit(8)] },
  new_arrivals: { type: "new_arrivals", label: "New arrivals", description: "Products marked as new", fields: [title, limit(8)] },
  promo_banner: {
    type: "promo_banner", label: "Promotional banner", description: "Banner from the Banners list or inline",
    fields: [
      { name: "source", label: "Content", type: "select", default: "inline", options: [{ value: "inline", label: "Write here" }, { value: "banners", label: "Active promo banners" }] },
      title, subtitle, { name: "image", label: "Image", type: "media" }, ...cta("cta", "Button"),
    ],
  },
  image_text: {
    type: "image_text", label: "Image and text", description: "Image beside text",
    fields: [title, { name: "body", label: "Text", type: "html", translatable: true }, { name: "image", label: "Image", type: "media" },
      { name: "image_position", label: "Image position", type: "select", default: "left", options: [{ value: "left", label: "Left" }, { value: "right", label: "Right" }] },
      ...cta("cta", "Button")],
  },
  rich_text: { type: "rich_text", label: "Text", description: "Formatted text", fields: [title, { name: "body", label: "Text", type: "html", translatable: true, required: true }] },
  video: {
    type: "video", label: "Video", description: "YouTube or Vimeo video",
    fields: [title, { name: "url", label: "YouTube / Vimeo link", type: "url", required: true, help: "e.g. https://www.youtube.com/watch?v=…" }, { name: "caption", label: "Caption", type: "text", translatable: true }],
  },
  service_cards: {
    type: "service_cards", label: "Repair services", description: "Cards of repair services",
    fields: [title, subtitle, { name: "source", label: "Services", type: "select", default: "all", options: [{ value: "all", label: "All published" }, { value: "manual", label: "Pick manually" }] },
      { name: "service_ids", label: "Services (manual)", type: "services" }, limit(6, 12)],
  },
  brand_showcase: {
    type: "brand_showcase", label: "Brands", description: "Brand logos",
    fields: [title, { name: "source", label: "Brands", type: "select", default: "all", options: [{ value: "all", label: "All published" }, { value: "manual", label: "Pick manually" }] },
      { name: "brand_ids", label: "Brands (manual)", type: "brands" }, limit(12, 30)],
  },
  testimonials: { type: "testimonials", label: "Customer testimonials", description: "Verified testimonials only", fields: [title, limit(6, 12)] },
  faqs: { type: "faqs", label: "FAQs", description: "General questions", fields: [title, limit(8, 30)] },
  image_gallery: {
    type: "image_gallery", label: "Image gallery", description: "Photos from a gallery or picked images",
    fields: [title, { name: "gallery_id", label: "Gallery", type: "gallery" },
      { name: "images", label: "Or pick images", type: "list", max: 24, fields: [{ name: "image", label: "Image", type: "media" }, { name: "caption", label: "Caption", type: "text", translatable: true }] }],
  },
  store_info: { type: "store_info", label: "Store location & hours", description: "Address, hours and map link from Business settings", fields: [title] },
  contact_info: { type: "contact_info", label: "Contact details", description: "Phone, WhatsApp, email from Business settings", fields: [title] },
  contact_form: { type: "contact_form", label: "Contact form", description: "Message form saved to the dashboard", fields: [title, subtitle] },
  repair_cta: { type: "repair_cta", label: "Repair call-to-action", description: "Invite customers to request a repair", fields: [title, subtitle, { name: "button_label", label: "Button label", type: "text", translatable: true }] },
  general_cta: { type: "general_cta", label: "Call-to-action", description: "Heading, text and buttons", fields: [title, subtitle, ...cta("cta", "Main button"), ...cta("secondary", "Second button")] },
  blog_articles: {
    type: "blog_articles", label: "Articles & guides", description: "Latest blog posts / buying guides",
    fields: [title, { name: "kind", label: "Type", type: "select", default: "all", options: [{ value: "all", label: "All" }, { value: "article", label: "Articles" }, { value: "buying_guide", label: "Buying guides" }] }, limit(3, 12)],
  },
  business_highlights: {
    type: "business_highlights", label: "Business highlights", description: "Short facts about the business (only true statements)",
    fields: [title, {
      name: "items", label: "Highlights", type: "list", max: 8,
      fields: [{ name: "icon", label: "Icon", type: "select", default: "wrench", options: ["wrench", "flame", "shield", "truck", "clock", "store", "badge", "phone"].map((v) => ({ value: v, label: v })) },
        { name: "title", label: "Title", type: "text", translatable: true }, { name: "text", label: "Text", type: "textarea", translatable: true }],
    }],
  },
  divider: { type: "divider", label: "Divider", description: "A horizontal line", fields: [] },
  spacer: { type: "spacer", label: "Spacer", description: "Empty space", fields: [{ name: "size", label: "Size", type: "select", default: "md", options: [{ value: "sm", label: "Small" }, { value: "md", label: "Medium" }, { value: "lg", label: "Large" }] }] },
};

// ---------------------------------------------------------------------------
// Zod generation
// ---------------------------------------------------------------------------
const uuid = z.string().uuid();
const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal("")).transform((v) => v || undefined);

function fieldSchema(f: Field): z.ZodTypeAny {
  switch (f.type) {
    case "text":
      return f.required ? z.string().trim().min(1, `${f.label} is required`).max(f.max ?? 300) : optionalText(f.max ?? 300);
    case "textarea":
      return f.required ? z.string().trim().min(1).max(2000) : optionalText(2000);
    case "html":
      return f.required ? z.string().trim().min(1, `${f.label} is required`).max(50000) : optionalText(50000);
    case "url":
      return z.string().trim().max(2000).optional().or(z.literal("")).transform((v) => v || undefined)
        .refine((v) => v === undefined || isSafeLink(v), `${f.label} must be a safe link (/page, https://…, tel:, mailto:)`)
        .refine((v) => !f.required || !!v, `${f.label} is required`);
    case "media":
    case "category":
    case "brand":
    case "gallery":
      return uuid.optional().or(z.literal("")).transform((v) => v || undefined);
    case "number":
      return z.coerce.number().min(f.min ?? -1e9).max(f.max ?? 1e9).optional();
    case "boolean":
      return z.boolean().optional();
    case "select":
      return z.enum(f.options!.map((o) => o.value) as [string, ...string[]]).optional();
    case "products":
    case "categories":
    case "brands":
    case "services":
      return z.array(uuid).max(48).optional();
    case "list":
      return z.array(objectSchema(f.fields ?? [])).max(f.max ?? 20).optional();
  }
}

function objectSchema(fields: Field[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    shape[f.name] = fieldSchema(f);
    if (f.translatable) shape[`${f.name}_ur`] = fieldSchema({ ...f, required: false });
  }
  return z.object(shape).strip();
}

const schemaCache = new Map<SectionType, z.ZodTypeAny>();
export function sectionSchema(type: SectionType) {
  if (!schemaCache.has(type)) {
    schemaCache.set(type, objectSchema([...sectionDefs[type].fields, ...layoutFields]));
  }
  return schemaCache.get(type)!;
}

export function isSectionType(t: string): t is SectionType {
  return (sectionTypes as readonly string[]).includes(t);
}

/** Validate + normalise a section config; throws a readable error. */
export function validateSection(type: string, config: unknown): Record<string, unknown> {
  if (!isSectionType(type)) throw new Error(`Unknown section type "${type}"`);
  const r = sectionSchema(type).safeParse(config ?? {});
  if (!r.success) {
    throw new Error(`${sectionDefs[type].label}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  }
  return r.data as Record<string, unknown>;
}

/** Default config for a new section (field defaults). */
export function defaultConfig(type: SectionType): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of [...sectionDefs[type].fields, ...layoutFields]) if (f.default !== undefined) out[f.name] = f.default;
  return out;
}

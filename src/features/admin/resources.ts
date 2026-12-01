import type { Permission } from "@/lib/auth/dal";
import { TAG } from "@/lib/data/tags";

/**
 * Declarative admin resources. Each one produces a list page, a create/edit form, Zod validation and a
 * save action. Writes always run as the signed-in user, so the database (RLS) enforces permissions too.
 */
export type FieldType =
  | "text" | "textarea" | "html" | "number" | "money" | "boolean" | "select" | "relation" | "media"
  | "datetime" | "slug" | "url" | "email" | "phone" | "steps" | "media_list";

export interface RField {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** a sibling `${name}_ur` column exists for the Urdu version */
  ur?: boolean;
  options?: { value: string; label: string }[];
  relation?: { table: string; label: string; orderBy?: string };
  slugFrom?: string;
  help?: string;
  max?: number;
  min?: number;
  default?: unknown;
  /** shown in a second column on wide screens */
  side?: boolean;
}

export interface Resource {
  key: string;
  table: string;
  title: string;
  singular: string;
  description: string;
  permission: Permission;
  fields: RField[];
  list: { name: string; label: string; type?: "badge" | "boolean" | "date" | "money" }[];
  orderBy: { column: string; ascending?: boolean }[];
  search?: string[];
  tags: string[];
  /** public URL for "View on website" */
  publicPath?: (row: Record<string, unknown>) => string | null;
  deletable?: boolean;
}

const status = (def = "draft"): RField => ({
  name: "status", label: "Status", type: "select", default: def, side: true,
  options: [{ value: "draft", label: "Draft (hidden)" }, { value: "published", label: "Published" }, { value: "archived", label: "Archived" }],
});
const sort: RField = { name: "sort_order", label: "Display order", type: "number", default: 0, side: true, help: "Lower numbers appear first" };
const slug = (from = "name"): RField => ({ name: "slug", label: "URL slug", type: "slug", required: true, slugFrom: from, help: "Lowercase words joined with hyphens. Changing it later keeps old links working." });

export const resources: Record<string, Resource> = {
  brands: {
    key: "brands", table: "brands", title: "Brands", singular: "Brand", permission: "categories.manage",
    description: "Manufacturers and brands you sell or repair.",
    fields: [
      { name: "name", label: "Brand name", type: "text", required: true, ur: true, max: 120 }, slug(),
      { name: "description", label: "Description", type: "textarea", ur: true },
      { name: "logo_media_id", label: "Logo", type: "media", side: true }, status("published"), sort,
    ],
    list: [{ name: "name", label: "Name" }, { name: "slug", label: "Slug" }, { name: "status", label: "Status", type: "badge" }],
    orderBy: [{ column: "sort_order" }, { column: "name" }], search: ["name", "slug"], tags: [TAG.brands, TAG.products],
    publicPath: (r) => (r.status === "published" ? `/brands/${r.slug}` : null), deletable: true,
  },
  attribute_groups: {
    key: "attribute_groups", table: "attribute_groups", title: "Attribute groups", singular: "Attribute group", permission: "categories.manage",
    description: "Optional headings that group attributes in the specifications table.",
    fields: [{ name: "name", label: "Name", type: "text", required: true, ur: true }, sort],
    list: [{ name: "name", label: "Name" }, { name: "sort_order", label: "Order" }],
    orderBy: [{ column: "sort_order" }, { column: "name" }], tags: [TAG.attributes], deletable: true,
  },
  appliance_models: {
    key: "appliance_models", table: "appliance_models", title: "Appliance models", singular: "Appliance model", permission: "products.manage",
    description: "Appliance models used to record VERIFIED spare-part compatibility.",
    fields: [
      { name: "appliance_type", label: "Appliance type", type: "text", required: true, help: "e.g. Gas stove, Geyser" },
      { name: "brand_id", label: "Brand", type: "relation", relation: { table: "brands", label: "name" } },
      { name: "model_number", label: "Model number", type: "text", required: true },
      { name: "name", label: "Model name (optional)", type: "text" },
    ],
    list: [{ name: "appliance_type", label: "Type" }, { name: "model_number", label: "Model" }, { name: "name", label: "Name" }],
    orderBy: [{ column: "appliance_type" }, { column: "model_number" }], search: ["model_number", "appliance_type", "name"], tags: [TAG.products], deletable: true,
  },
  suppliers: {
    key: "suppliers", table: "suppliers", title: "Suppliers", singular: "Supplier", permission: "suppliers.manage",
    description: "Where you buy stock from. Private: never shown on the website.",
    fields: [
      { name: "name", label: "Company / name", type: "text", required: true }, { name: "contact_person", label: "Contact person", type: "text" },
      { name: "phone", label: "Phone", type: "phone" }, { name: "whatsapp", label: "WhatsApp", type: "phone" },
      { name: "email", label: "Email", type: "email" }, { name: "address", label: "Address", type: "textarea" },
      { name: "notes", label: "Notes", type: "textarea" }, { name: "is_active", label: "Active", type: "boolean", default: true, side: true },
    ],
    list: [{ name: "name", label: "Name" }, { name: "contact_person", label: "Contact" }, { name: "phone", label: "Phone" }, { name: "is_active", label: "Active", type: "boolean" }],
    orderBy: [{ column: "name" }], search: ["name", "contact_person", "phone"], tags: [],
  },
  customers: {
    key: "customers", table: "customers", title: "Customers", singular: "Customer", permission: "customers.manage",
    description: "Customers are created automatically from enquiries and repair requests, or added here.",
    fields: [
      { name: "name", label: "Name", type: "text", required: true }, { name: "phone", label: "Phone", type: "phone" },
      { name: "whatsapp", label: "WhatsApp", type: "phone" }, { name: "email", label: "Email", type: "email" },
      { name: "address", label: "Address", type: "textarea" }, { name: "notes", label: "Internal notes", type: "textarea" },
    ],
    list: [{ name: "name", label: "Name" }, { name: "phone", label: "Phone" }, { name: "email", label: "Email" }, { name: "created_at", label: "Since", type: "date" }],
    orderBy: [{ column: "created_at", ascending: false }], search: ["name", "phone", "email"], tags: [],
  },
  inventory_locations: {
    key: "inventory_locations", table: "inventory_locations", title: "Stock locations", singular: "Location", permission: "inventory.manage",
    description: "Shops or stores where stock is kept.",
    fields: [{ name: "name", label: "Name", type: "text", required: true }, { name: "is_active", label: "Active", type: "boolean", default: true }],
    list: [{ name: "name", label: "Name" }, { name: "is_default", label: "Default", type: "boolean" }, { name: "is_active", label: "Active", type: "boolean" }],
    orderBy: [{ column: "name" }], tags: [],
  },
  service_categories: {
    key: "service_categories", table: "service_categories", title: "Service categories", singular: "Service category", permission: "repairs.manage",
    description: "Groups of repair services.",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, ur: true }, slug(),
      { name: "description", label: "Description", type: "textarea", ur: true }, { name: "image_media_id", label: "Image", type: "media", side: true },
      status("published"), sort,
    ],
    list: [{ name: "name", label: "Name" }, { name: "status", label: "Status", type: "badge" }],
    orderBy: [{ column: "sort_order" }, { column: "name" }], tags: [TAG.services], deletable: true,
  },
  services: {
    key: "services", table: "services", title: "Repair services", singular: "Service", permission: "repairs.manage",
    description: "Only publish services you actually offer. Drafts stay hidden.",
    fields: [
      { name: "name", label: "Service name", type: "text", required: true, ur: true }, slug(),
      { name: "category_id", label: "Category", type: "relation", relation: { table: "service_categories", label: "name" }, side: true },
      { name: "summary", label: "Short summary", type: "textarea", ur: true, max: 400 },
      { name: "description", label: "Full description", type: "html", ur: true },
      { name: "process_steps", label: "Repair process (steps)", type: "steps" },
      { name: "inspection_requirements", label: "Inspection requirements", type: "textarea" },
      {
        name: "pricing_mode", label: "Pricing", type: "select", default: "inspection_required", side: true,
        options: [{ value: "inspection_required", label: "Price after inspection" }, { value: "fixed", label: "Fixed price" }, { value: "from", label: "Starting from" }, { value: "quote", label: "On request" }],
      },
      { name: "price_from", label: "Price (Rs)", type: "money", side: true, help: "Required for fixed / starting-from pricing" },
      { name: "inspection_fee", label: "Inspection fee (Rs)", type: "money", side: true },
      { name: "pricing_note", label: "Pricing note", type: "textarea" },
      { name: "offers_shop_repair", label: "Repair at the shop", type: "boolean", default: true, side: true },
      { name: "offers_home_visit", label: "Home visits", type: "boolean", default: false, side: true },
      { name: "is_safety_critical", label: "Gas / electrical safety work", type: "boolean", default: false, side: true, help: "Shows professional-only safety guidance" },
      { name: "safety_notice", label: "Custom safety notice", type: "textarea" },
      { name: "image_media_id", label: "Image", type: "media", side: true }, status(), sort,
    ],
    list: [{ name: "name", label: "Name" }, { name: "pricing_mode", label: "Pricing" }, { name: "status", label: "Status", type: "badge" }],
    orderBy: [{ column: "sort_order" }, { column: "name" }], search: ["name", "slug"], tags: [TAG.services],
    publicPath: (r) => (r.status === "published" ? `/services/${r.slug}` : null), deletable: true,
  },
  banners: {
    key: "banners", table: "banners", title: "Banners", singular: "Banner", permission: "cms.manage",
    description: "Promotional banners. Use the 'Promotional banner' page section with source 'Active promo banners'.",
    fields: [
      { name: "placement", label: "Placement", type: "select", default: "promo", side: true, options: [{ value: "promo", label: "Promotion" }, { value: "home_hero", label: "Homepage hero" }, { value: "category", label: "Category" }, { value: "announcement", label: "Announcement" }] },
      { name: "title", label: "Title", type: "text", ur: true }, { name: "subtitle", label: "Subtitle", type: "textarea", ur: true },
      { name: "image_media_id", label: "Image", type: "media" }, { name: "mobile_image_media_id", label: "Mobile image (optional)", type: "media" },
      { name: "link_url", label: "Link", type: "url" }, { name: "button_label", label: "Button label", type: "text", ur: true },
      { name: "starts_at", label: "Show from", type: "datetime", side: true }, { name: "ends_at", label: "Show until", type: "datetime", side: true },
      { name: "is_active", label: "Active", type: "boolean", default: true, side: true }, sort,
    ],
    list: [{ name: "title", label: "Title" }, { name: "placement", label: "Placement" }, { name: "is_active", label: "Active", type: "boolean" }, { name: "ends_at", label: "Ends", type: "date" }],
    orderBy: [{ column: "sort_order" }], tags: [TAG.content], deletable: true,
  },
  testimonials: {
    key: "testimonials", table: "testimonials", title: "Testimonials", singular: "Testimonial", permission: "cms.manage",
    description: "Only GENUINE customer feedback. It can be published only after you confirm it is verified and the customer agreed to publication.",
    fields: [
      { name: "author_name", label: "Customer name", type: "text", required: true }, { name: "author_title", label: "Location / description", type: "text" },
      { name: "body", label: "Testimonial", type: "textarea", required: true, ur: true, max: 1500 },
      { name: "rating", label: "Rating (1-5, optional)", type: "number", min: 1, max: 5, side: true },
      { name: "is_verified", label: "I confirm this is genuine customer feedback", type: "boolean", side: true },
      { name: "consent_obtained", label: "The customer agreed to publication", type: "boolean", side: true },
      status(), sort,
    ],
    list: [{ name: "author_name", label: "Customer" }, { name: "is_verified", label: "Verified", type: "boolean" }, { name: "status", label: "Status", type: "badge" }],
    orderBy: [{ column: "sort_order" }, { column: "created_at", ascending: false }], tags: [TAG.content], deletable: true,
  },
  faqs: {
    key: "faqs", table: "faqs", title: "FAQs", singular: "FAQ", permission: "cms.manage",
    description: "Frequently asked questions (general, or attached to a repair service).",
    fields: [
      { name: "question", label: "Question", type: "text", required: true, ur: true, max: 300 },
      { name: "answer", label: "Answer", type: "textarea", required: true, ur: true },
      { name: "scope", label: "Shown on", type: "select", default: "general", side: true, options: [{ value: "general", label: "FAQ page / sections" }, { value: "service", label: "A repair service page" }] },
      { name: "scope_id", label: "Service (if shown on a service)", type: "relation", relation: { table: "services", label: "name" }, side: true },
      status("published"), sort,
    ],
    list: [{ name: "question", label: "Question" }, { name: "scope", label: "Shown on" }, { name: "status", label: "Status", type: "badge" }],
    orderBy: [{ column: "sort_order" }], search: ["question"], tags: [TAG.content], deletable: true,
  },
  galleries: {
    key: "galleries", table: "galleries", title: "Galleries", singular: "Gallery", permission: "cms.manage",
    description: "Photo galleries of the shop, work and products.",
    fields: [
      { name: "title", label: "Title", type: "text", required: true, ur: true }, slug("title"),
      { name: "description", label: "Description", type: "textarea" },
      { name: "items", label: "Photos", type: "media_list" }, status(),
    ],
    list: [{ name: "title", label: "Title" }, { name: "status", label: "Status", type: "badge" }],
    orderBy: [{ column: "created_at", ascending: false }], tags: [TAG.content], deletable: true,
  },
  blog_categories: {
    key: "blog_categories", table: "blog_categories", title: "Blog categories", singular: "Blog category", permission: "cms.manage",
    description: "Topics for articles and buying guides.",
    fields: [{ name: "name", label: "Name", type: "text", required: true, ur: true }, slug(), status("published"), sort],
    list: [{ name: "name", label: "Name" }, { name: "status", label: "Status", type: "badge" }],
    orderBy: [{ column: "sort_order" }], tags: [TAG.blog], deletable: true,
  },
  blog_posts: {
    key: "blog_posts", table: "blog_posts", title: "Articles & guides", singular: "Article", permission: "cms.manage",
    description: "Blog articles and buying guides.",
    fields: [
      { name: "title", label: "Title", type: "text", required: true, ur: true, max: 200 }, slug("title"),
      { name: "kind", label: "Type", type: "select", default: "article", side: true, options: [{ value: "article", label: "Article" }, { value: "buying_guide", label: "Buying guide" }] },
      { name: "category_id", label: "Category", type: "relation", relation: { table: "blog_categories", label: "name" }, side: true },
      { name: "excerpt", label: "Short summary", type: "textarea", ur: true, max: 500 },
      { name: "body", label: "Article", type: "html", ur: true },
      { name: "cover_media_id", label: "Cover image", type: "media", side: true },
      status(), { name: "published_at", label: "Publish date", type: "datetime", side: true, help: "Leave empty to publish now" },
    ],
    list: [{ name: "title", label: "Title" }, { name: "kind", label: "Type" }, { name: "status", label: "Status", type: "badge" }, { name: "published_at", label: "Published", type: "date" }],
    orderBy: [{ column: "created_at", ascending: false }], search: ["title"], tags: [TAG.blog],
    publicPath: (r) => (r.status === "published" ? `/blog/${r.slug}` : null), deletable: true,
  },
  redirects: {
    key: "redirects", table: "redirects", title: "Redirects", singular: "Redirect", permission: "seo.manage",
    description: "Send visitors from an old address to a new one. Slug changes create these automatically.",
    fields: [
      { name: "from_path", label: "From (old path)", type: "text", required: true, help: "Starts with /, e.g. /old-page" },
      { name: "to_path", label: "To (new path or https:// URL)", type: "text", required: true },
      { name: "status_code", label: "Type", type: "select", default: "301", options: [{ value: "301", label: "301 Permanent" }, { value: "302", label: "302 Temporary" }] },
      { name: "is_active", label: "Active", type: "boolean", default: true },
    ],
    list: [{ name: "from_path", label: "From" }, { name: "to_path", label: "To" }, { name: "status_code", label: "Code" }, { name: "is_active", label: "Active", type: "boolean" }],
    orderBy: [{ column: "created_at", ascending: false }], search: ["from_path", "to_path"], tags: [TAG.redirects], deletable: true,
  },
};

export function getResource(key: string): Resource | null {
  return Object.prototype.hasOwnProperty.call(resources, key) ? resources[key] : null;
}

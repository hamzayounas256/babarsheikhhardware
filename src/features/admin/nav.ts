import type { Permission } from "@/lib/auth/dal";

export type NavItem = { href: string; label: string; icon: string; perms: Permission[] };
export type NavGroup = { label: string; items: NavItem[] };

/** Sidebar. Items are shown only to staff holding one of `perms` (pages re-check on the server). */
export const adminNav: NavGroup[] = [
  { label: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: "layout-dashboard", perms: [] }] },
  {
    label: "Sales & customers",
    items: [
      { href: "/admin/enquiries", label: "Enquiries", icon: "inbox", perms: ["enquiries.view"] },
      { href: "/admin/quotations", label: "Quotations", icon: "file-text", perms: ["quotations.manage", "sales.manage"] },
      { href: "/admin/invoices", label: "Invoices & payments", icon: "receipt", perms: ["sales.manage"] },
      { href: "/admin/r/customers", label: "Customers", icon: "users", perms: ["customers.manage"] },
    ],
  },
  {
    label: "Repairs",
    items: [
      { href: "/admin/repairs", label: "Repair jobs", icon: "wrench", perms: ["repairs.view", "repairs.manage", "repairs.work_assigned"] },
      { href: "/admin/r/services", label: "Repair services", icon: "hammer", perms: ["repairs.manage"] },
      { href: "/admin/r/service_categories", label: "Service categories", icon: "folder", perms: ["repairs.manage"] },
    ],
  },
  {
    label: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", icon: "package", perms: ["products.manage"] },
      { href: "/admin/categories", label: "Categories", icon: "folder-tree", perms: ["categories.manage"] },
      { href: "/admin/attributes", label: "Attributes & sizes", icon: "sliders-horizontal", perms: ["categories.manage"] },
      { href: "/admin/r/brands", label: "Brands", icon: "badge", perms: ["categories.manage"] },
      { href: "/admin/r/appliance_models", label: "Appliance models", icon: "plug", perms: ["products.manage"] },
      { href: "/admin/import-export", label: "Import / export", icon: "arrow-down-up", perms: ["products.manage", "data.export"] },
    ],
  },
  {
    label: "Inventory",
    items: [
      { href: "/admin/inventory", label: "Stock", icon: "boxes", perms: ["inventory.view", "inventory.manage"] },
      { href: "/admin/purchases", label: "Purchases", icon: "truck", perms: ["suppliers.manage"] },
      { href: "/admin/r/suppliers", label: "Suppliers", icon: "factory", perms: ["suppliers.manage"] },
      { href: "/admin/r/inventory_locations", label: "Locations", icon: "map-pin", perms: ["inventory.manage"] },
    ],
  },
  {
    label: "Website",
    items: [
      { href: "/admin/pages", label: "Pages & homepage", icon: "layout-template", perms: ["cms.manage"] },
      { href: "/admin/menus", label: "Menus", icon: "menu", perms: ["cms.manage"] },
      { href: "/admin/media", label: "Media library", icon: "image", perms: ["media.manage"] },
      { href: "/admin/r/banners", label: "Banners", icon: "megaphone", perms: ["cms.manage"] },
      { href: "/admin/r/testimonials", label: "Testimonials", icon: "quote", perms: ["cms.manage"] },
      { href: "/admin/r/faqs", label: "FAQs", icon: "circle-help", perms: ["cms.manage"] },
      { href: "/admin/r/galleries", label: "Galleries", icon: "images", perms: ["cms.manage"] },
      { href: "/admin/r/blog_posts", label: "Articles & guides", icon: "newspaper", perms: ["cms.manage"] },
      { href: "/admin/r/blog_categories", label: "Article categories", icon: "tags", perms: ["cms.manage"] },
      { href: "/admin/forms", label: "Forms & submissions", icon: "clipboard-list", perms: ["forms.manage"] },
      { href: "/admin/r/redirects", label: "Redirects (SEO)", icon: "corner-up-right", perms: ["seo.manage"] },
    ],
  },
  {
    label: "Settings",
    items: [
      { href: "/admin/settings", label: "Business settings", icon: "store", perms: ["settings.manage"] },
      { href: "/admin/theme", label: "Theme & branding", icon: "palette", perms: ["settings.manage"] },
      { href: "/admin/staff", label: "Staff & roles", icon: "shield", perms: ["staff.manage"] },
      { href: "/admin/audit", label: "Audit log", icon: "history", perms: ["audit.view"] },
      { href: "/admin/account", label: "My account", icon: "user", perms: [] },
    ],
  },
];

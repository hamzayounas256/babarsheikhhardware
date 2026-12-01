/** Cache tags. Admin mutations call updateTag()/revalidateTag() with these after writing. */
export const TAG = {
  settings: "settings",
  theme: "theme",
  menus: "menus",
  categories: "categories",
  brands: "brands",
  attributes: "attributes",
  products: "products",
  product: (slug: string) => `product:${slug}`,
  services: "services",
  pages: "pages",
  page: (slug: string) => `page:${slug}`,
  content: "content", // banners, testimonials, faqs, galleries
  blog: "blog",
  media: "media",
  redirects: "redirects",
  forms: "forms",
} as const;

/** Formatting helpers. Money is handled as strings/numbers coming from PostgreSQL numeric. */

const pkr = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

const num = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** Price in rupees: Urdu pages read "1,200 روپے", English pages "Rs 1,200". */
export function formatPKR(value: number | string | null | undefined, lang?: string): string {
  if (value === null || value === undefined || value === "") return "";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "";
  if (lang === "ur") return `${num.format(n)} روپے`;
  return pkr.format(n).replace("PKR", "Rs").replace(/ /g, " ");
}

const dateFmt = new Intl.DateTimeFormat("en-PK", {
  timeZone: "Asia/Karachi",
  year: "numeric",
  month: "short",
  day: "numeric",
});
const dateFmtUr = new Intl.DateTimeFormat("ur-PK-u-nu-latn", { timeZone: "Asia/Karachi", year: "numeric", month: "long", day: "numeric" });
const dateTimeFmtUr = new Intl.DateTimeFormat("ur-PK-u-nu-latn", { timeZone: "Asia/Karachi", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const dateTimeFmt = new Intl.DateTimeFormat("en-PK", {
  timeZone: "Asia/Karachi",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatDate(v: string | Date | null | undefined, lang?: string): string {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  return Number.isNaN(d.getTime()) ? "" : (lang === "ur" ? dateFmtUr : dateFmt).format(d);
}

export function formatDateTime(v: string | Date | null | undefined, lang?: string): string {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  return Number.isNaN(d.getTime()) ? "" : (lang === "ur" ? dateTimeFmtUr : dateTimeFmt).format(d);
}

export function formatQty(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return "";
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

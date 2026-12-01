/**
 * Link safety + WhatsApp click-to-chat helpers. Mirrors the database's is_safe_link() so the UI
 * rejects the same things the database would.
 */

export function isSafeLink(u: string | null | undefined): u is string {
  if (!u || u.length > 2000) return false;
  if (/[\s<>"'`\\]/.test(u)) return false;
  if (/^\s*(javascript|data|vbscript|file|blob):/i.test(u)) return false;
  if (u.startsWith("//")) return false;
  return (
    u.startsWith("/") ||
    /^https?:\/\/[^/]+/i.test(u) ||
    /^mailto:[^@]+@[^@]+$/i.test(u) ||
    /^tel:\+?[0-9]+$/i.test(u) ||
    /^#[A-Za-z0-9_-]+$/.test(u)
  );
}

export function isExternal(u: string): boolean {
  return /^https?:\/\//i.test(u);
}

/** Normalize a Pakistani/international number to digits suitable for wa.me (e.g. 923001234567). */
export function toWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^0-9]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = "92" + d.slice(1);
  return d.length >= 10 && d.length <= 15 ? d : null;
}

export function whatsappUrl(number: string | null | undefined, message: string): string | null {
  const n = toWhatsAppNumber(number);
  if (!n) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(message)}`;
}

export function telHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw.replace(/[^0-9+]/g, "");
  return d.length >= 7 ? `tel:${d}` : null;
}

/** Only allow same-site relative redirects after login etc. (prevents open redirects). */
export function safeNextPath(next: string | null | undefined, fallback = "/admin"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

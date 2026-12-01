import "server-only";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { connection } from "next/server";
import { getRedirect } from "./public";
import { href } from "@/lib/i18n/config";

/** Before showing a 404, follow an owner/automatic redirect for this path (slug changes, moved categories). */
export async function notFoundOrRedirect(lang: string, path: string): Promise<never> {
  const r = await getRedirect(path);
  if (r) {
    const to = r.to_path.startsWith("/") ? href(lang, r.to_path) : r.to_path;
    if (r.status_code === 301 || r.status_code === 308) permanentRedirect(to);
    redirect(to);
  }
  // Never cache a "not found" for this URL: the owner may publish a page/product here at any moment.
  await connection();
  notFound();
}

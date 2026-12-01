"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Next.js scrolls only to the top of the changed page segment (below the announcement bar, top bar and
 * sticky header), which leaves visitors part-way down the new page with its heading hidden under the
 * header. This scrolls the WINDOW to the very top whenever a new page (or a new results page) opens.
 *
 * Not on Back/Forward (the browser restores the previous position), not when only listing filters or
 * sorting change (so the page doesn't jump while choosing filters), and not for #anchor links.
 */
export function ScrollToTop() {
  const pathname = usePathname();
  const page = useSearchParams().get("page") ?? "1";
  const key = `${pathname}|${page}`;
  const last = useRef(key);
  const fromHistory = useRef(false);

  useEffect(() => {
    const onPop = () => { fromHistory.current = true; };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    if (fromHistory.current) { fromHistory.current = false; return; }
    if (window.location.hash) return;
    // after Next.js has applied its own segment scroll for this navigation
    requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
  }, [key]);

  return null;
}

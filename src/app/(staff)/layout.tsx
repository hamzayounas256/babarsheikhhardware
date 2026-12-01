import type { Metadata, Viewport } from "next";
import "../globals.css";
import { fontVars } from "../fonts";

/**
 * Root layout for the staff area (/admin, /login, password reset). Deliberately independent of the
 * owner-editable storefront theme so security-critical controls always stay legible and usable.
 */
export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s · Babar Sheikh Hardware Admin" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#142334" };

export default function StaffRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={`${fontVars} h-full antialiased`}>
      <body className="min-h-full bg-background">{children}</body>
    </html>
  );
}

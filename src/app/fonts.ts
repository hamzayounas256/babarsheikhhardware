import { Inter, Manrope, Noto_Sans_Arabic } from "next/font/google";

export const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
export const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], display: "swap" });
// Urdu (Arabic script). Not preloaded: its unicode-range makes browsers fetch it only on pages with Urdu text,
// keeping ~160 KB off English page loads. display "optional" avoids a late font swap (layout shift) on Urdu pages.
// Used as a fallback after the Latin face so mixed text renders well.
export const urdu = Noto_Sans_Arabic({ variable: "--font-urdu", subsets: ["arabic"], display: "optional", preload: false });

export const fontVars = `${inter.variable} ${manrope.variable} ${urdu.variable}`;

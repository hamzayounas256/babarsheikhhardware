import { Inter, Manrope, Noto_Sans_Arabic } from "next/font/google";

export const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
export const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], display: "swap" });
// Urdu (Arabic script). Used as a fallback after the Latin face so mixed text renders well.
export const urdu = Noto_Sans_Arabic({ variable: "--font-urdu", subsets: ["arabic"], display: "swap" });

export const fontVars = `${inter.variable} ${manrope.variable} ${urdu.variable}`;

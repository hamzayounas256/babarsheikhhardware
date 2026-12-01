"use client";

export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="h-10 rounded-card bg-navy px-4 font-semibold text-white">Print / Save as PDF</button>;
}

import { cn } from "@/lib/utils/cn";

/**
 * Illustration fallbacks for categories, products and services that have no photo yet.
 * Inline SVG (no extra requests, scales crisply, themable via CSS variables). The illustration is picked
 * from the category path / name with keyword rules, so categories the owner creates later also get one.
 * Real uploaded photos always take priority over these.
 */

export type ArtKey =
  | "stove" | "burner" | "gas" | "geyser" | "heater" | "bolt" | "hinge" | "lock" | "tap" | "pipe" | "pump" | "tools"
  | "drill" | "plug" | "bulb" | "tube" | "brush" | "hood" | "fan" | "wheel" | "flame" | "repair" | "box";

/** Ordered rules: first match wins. Tested against each path segment from most to least specific. */
const RULES: [RegExp, ArtKey][] = [
  [/geyser|water-heater|water heater/, "geyser"],
  [/heater|radiator|halogen/, "heater"],
  [/lighter/, "flame"],
  [/control.knob|knob adapter|ignit|electrode|pan-support|grate|thermocouple|burner-head|burner-cap|burner-assembl|burner set|caps|tray|glass-panel|stove-spare|spare part/, "burner"],
  [/stove|chulha|hob|cooking|tandoor|induction|range|bhatti|tawa|hot plate|cooker|oven/, "stove"],
  [/hood|chimney/, "hood"],
  [/exhaust|fan/, "fan"],
  [/regulator|gas|lpg|cylinder|fire/, "gas"],
  [/hinge|kabza/, "hinge"],
  [/lock|padlock/, "lock"],
  [/wheel|castor/, "wheel"],
  [/drill(?!ing)|grinder|cutting-machine|marble cutter|power-tool|disc|bits/, "drill"],
  [/pump|motor/, "pump"],
  [/tap|mixer|shower|faucet|bathroom|sanitary/, "tap"],
  [/pipe|fitting|valve|drain|plumb|tank/, "pipe"],
  [/wall-plug|anchor|screw|bolt|nut|washer|nail|fastener|bracket|hook|clamp|handle|door|window|drawer|channel|hardware/, "bolt"],
  [/bulb|light|led|lamp/, "bulb"],
  [/paint|brush|roller|abrasive|sand/, "brush"],
  [/glue|adhesive|epoxy|seal|silicone|teflon|grease|lubric/, "tube"],
  [/switch|socket|plug|extension|wire|cable|electric|connector|insulation/, "plug"],
  [/hammer|spanner|wrench|plier|screwdriver|tool|saw|cutter|measur|tape|level/, "tools"],
  [/repair|service|install|maintenance|conversion/, "repair"],
  [/kitchen|rack|stand|household/, "flame"],
];

export function artFor(hint: string | null | undefined): ArtKey {
  if (!hint) return "box";
  const segments = hint.toLowerCase().split("/").reverse();
  for (const seg of segments) for (const [re, key] of RULES) if (re.test(seg)) return key;
  return "box";
}

const TINT: Record<ArtKey, string> = {
  stove: "from-orange-50 to-amber-100/70", burner: "from-orange-50 to-orange-100/70", gas: "from-amber-50 to-yellow-100/70",
  geyser: "from-sky-50 to-cyan-100/70", heater: "from-rose-50 to-orange-100/70", bolt: "from-slate-50 to-slate-200/70",
  hinge: "from-slate-50 to-zinc-200/70", lock: "from-zinc-50 to-amber-100/60", tap: "from-cyan-50 to-sky-100/70",
  pipe: "from-teal-50 to-cyan-100/70", pump: "from-sky-50 to-blue-100/70", tools: "from-blue-50 to-indigo-100/60",
  drill: "from-indigo-50 to-slate-200/70", plug: "from-yellow-50 to-amber-100/70", bulb: "from-yellow-50 to-lime-100/60",
  tube: "from-emerald-50 to-teal-100/60", brush: "from-violet-50 to-fuchsia-100/50", hood: "from-stone-50 to-stone-200/70",
  fan: "from-sky-50 to-slate-200/70", wheel: "from-neutral-50 to-neutral-200/70", flame: "from-orange-50 to-red-100/60",
  repair: "from-orange-50 to-slate-200/70", box: "from-slate-50 to-slate-200/70",
};

const N = "var(--brand-navy)";
const O = "var(--brand-orange)";

/* Each drawing uses a 64×64 grid. Navy = structure, orange = accent (flame, water, energy). */
const DRAW: Record<ArtKey, React.ReactNode> = {
  stove: (<>
    <rect x="8" y="26" width="48" height="26" rx="4" fill="#fff" stroke={N} strokeWidth="2.5" />
    <path d="M8 34h48" stroke={N} strokeWidth="2" />
    <ellipse cx="22" cy="26" rx="9" ry="3" fill={O} fillOpacity=".25" stroke={N} strokeWidth="2.5" />
    <ellipse cx="42" cy="26" rx="9" ry="3" fill={O} fillOpacity=".25" stroke={N} strokeWidth="2.5" />
    <path d="M18 21c0-3 4-4 4-8 2 3 4 4 4 8M38 21c0-3 4-4 4-8 2 3 4 4 4 8" stroke={O} strokeWidth="2.5" strokeLinecap="round" fill="none" />
    <circle cx="20" cy="43" r="3.5" fill={N} /><circle cx="32" cy="43" r="3.5" fill={N} /><circle cx="44" cy="43" r="3.5" fill={N} />
  </>),
  burner: (<>
    <circle cx="32" cy="34" r="20" fill="#fff" stroke={N} strokeWidth="2.5" />
    <circle cx="32" cy="34" r="12" fill={O} fillOpacity=".2" stroke={N} strokeWidth="2.5" />
    <circle cx="32" cy="34" r="5" fill={N} />
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
      <path key={a} d="M32 18v-5" transform={`rotate(${a} 32 34)`} stroke={O} strokeWidth="3" strokeLinecap="round" />
    ))}
  </>),
  gas: (<>
    <path d="M20 26a12 12 0 0 1 24 0v24a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4z" fill="#fff" stroke={N} strokeWidth="2.5" />
    <rect x="26" y="8" width="12" height="7" rx="2" fill={N} />
    <path d="M32 15v4" stroke={N} strokeWidth="2.5" />
    <circle cx="32" cy="36" r="7" fill={O} fillOpacity=".2" stroke={N} strokeWidth="2.2" />
    <path d="M32 36l3-4" stroke={O} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M44 22c5 0 9 3 9 9" stroke={N} strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <path d="M20 46h24" stroke={N} strokeWidth="2" />
  </>),
  geyser: (<>
    <rect x="18" y="6" width="28" height="44" rx="10" fill="#fff" stroke={N} strokeWidth="2.5" />
    <circle cx="32" cy="22" r="6" fill={O} fillOpacity=".2" stroke={N} strokeWidth="2.2" />
    <path d="M32 22v-4" stroke={N} strokeWidth="2.2" strokeLinecap="round" />
    <path d="M28 38c0-2.5 4-3.5 4-7 2 2.5 4 3.5 4 7a4 4 0 0 1-8 0z" fill={O} />
    <path d="M24 50v8M40 50v8" stroke={N} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M44 58c0 2-1.5 3-3 3" stroke="#0ea5e9" strokeWidth="2.5" strokeLinecap="round" fill="none" />
  </>),
  heater: (<>
    <rect x="10" y="12" width="44" height="34" rx="5" fill="#fff" stroke={N} strokeWidth="2.5" />
    <rect x="16" y="18" width="32" height="20" rx="2" fill={O} fillOpacity=".25" stroke={N} strokeWidth="2" />
    <path d="M24 18v20M32 18v20M40 18v20" stroke={O} strokeWidth="2" />
    <path d="M16 46v8M48 46v8" stroke={N} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M20 8c2-2 0-4 2-6M32 8c2-2 0-4 2-6M44 8c2-2 0-4 2-6" stroke={O} strokeWidth="2" strokeLinecap="round" fill="none" />
  </>),
  bolt: (<>
    <path d="M14 14l8-6 10 4v8l-8 6-10-4z" fill={O} fillOpacity=".25" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M24 24l20 22" stroke={N} strokeWidth="7" strokeLinecap="round" />
    <path d="M24 24l20 22" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="2 3" />
    <path d="M40 50l6-4 8 3v7l-6 4-8-3z" fill="#fff" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <circle cx="47" cy="53" r="2.5" fill={N} />
  </>),
  hinge: (<>
    <rect x="10" y="14" width="20" height="36" rx="2" fill="#fff" stroke={N} strokeWidth="2.5" />
    <rect x="34" y="14" width="20" height="36" rx="2" fill={O} fillOpacity=".2" stroke={N} strokeWidth="2.5" />
    <rect x="29" y="10" width="6" height="44" rx="3" fill={N} />
    {[22, 32, 42].map((y) => <g key={y}><circle cx="20" cy={y} r="2.5" fill={N} /><circle cx="44" cy={y} r="2.5" fill={N} /></g>)}
  </>),
  lock: (<>
    <path d="M22 28v-8a10 10 0 0 1 20 0v8" stroke={N} strokeWidth="3.5" fill="none" />
    <rect x="14" y="28" width="36" height="28" rx="5" fill={O} fillOpacity=".3" stroke={N} strokeWidth="2.5" />
    <circle cx="32" cy="40" r="4" fill={N} /><path d="M32 42v7" stroke={N} strokeWidth="3" strokeLinecap="round" />
  </>),
  tap: (<>
    <rect x="6" y="20" width="10" height="16" rx="2" fill={N} />
    <path d="M16 24h22a8 8 0 0 1 8 8v4" stroke={N} strokeWidth="6" fill="none" strokeLinecap="round" />
    <path d="M28 14h12M34 14v10" stroke={N} strokeWidth="3" strokeLinecap="round" />
    <path d="M46 44c0 0-4 5-4 8a4 4 0 0 0 8 0c0-3-4-8-4-8z" fill="#0ea5e9" />
    <circle cx="46" cy="58" r="1.5" fill={O} />
  </>),
  pipe: (<>
    <path d="M8 22h24a10 10 0 0 1 10 10v24" stroke={N} strokeWidth="10" fill="none" />
    <path d="M8 22h24a10 10 0 0 1 10 10v24" stroke="#fff" strokeWidth="5" fill="none" />
    <rect x="16" y="14" width="6" height="16" rx="1.5" fill={O} />
    <rect x="34" y="42" width="16" height="6" rx="1.5" fill={O} />
  </>),
  pump: (<>
    <circle cx="26" cy="36" r="14" fill="#fff" stroke={N} strokeWidth="2.5" />
    <circle cx="26" cy="36" r="5" fill={O} fillOpacity=".35" stroke={N} strokeWidth="2" />
    <rect x="38" y="28" width="18" height="16" rx="3" fill={N} />
    <path d="M26 22V10h14" stroke={N} strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d="M12 52h28" stroke={N} strokeWidth="3" strokeLinecap="round" />
    <path d="M44 10c0 0-3 4-3 6a3 3 0 0 0 6 0c0-2-3-6-3-6z" fill="#0ea5e9" />
  </>),
  tools: (<>
    <path d="M14 50L38 26" stroke={N} strokeWidth="5" strokeLinecap="round" />
    <path d="M34 14l12-4 8 8-4 12-6-2-10-10z" fill={O} fillOpacity=".3" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M50 50L26 26" stroke={N} strokeWidth="4" strokeLinecap="round" />
    <path d="M16 12a8 8 0 0 0 10 10l-4 4-6-6z" fill="#fff" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
  </>),
  drill: (<>
    <path d="M10 18h30a8 8 0 0 1 8 8v2a8 8 0 0 1-8 8H24l-4 18h-8l2-18h-4z" fill="#fff" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <rect x="12" y="20" width="12" height="8" rx="2" fill={O} fillOpacity=".35" />
    <path d="M48 27h10" stroke={N} strokeWidth="3" strokeLinecap="round" />
    <path d="M50 24l2 6M54 24l2 6" stroke={O} strokeWidth="1.8" />
    <path d="M24 36l-2 10" stroke={O} strokeWidth="3" strokeLinecap="round" />
  </>),
  plug: (<>
    <rect x="16" y="20" width="32" height="24" rx="6" fill="#fff" stroke={N} strokeWidth="2.5" />
    <path d="M24 20V10M40 20V10" stroke={N} strokeWidth="4" strokeLinecap="round" />
    <path d="M32 44v12" stroke={N} strokeWidth="4" strokeLinecap="round" />
    <path d="M34 25l-6 8h6l-4 7" stroke={O} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>),
  bulb: (<>
    <path d="M32 8a16 16 0 0 0-9 29c2 2 3 4 3 7h12c0-3 1-5 3-7a16 16 0 0 0-9-29z" fill={O} fillOpacity=".25" stroke={N} strokeWidth="2.5" />
    <path d="M26 50h12M28 56h8" stroke={N} strokeWidth="3" strokeLinecap="round" />
    <path d="M29 30l3 4 3-4" stroke={O} strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <path d="M8 22h4M52 22h4M14 8l3 3M50 8l-3 3" stroke={O} strokeWidth="2.5" strokeLinecap="round" />
  </>),
  tube: (<>
    <path d="M18 14h28l-4 38a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4z" fill="#fff" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M26 6h12v8H26z" fill={N} />
    <rect x="22" y="24" width="20" height="14" rx="2" fill={O} fillOpacity=".3" />
    <path d="M28 31h8" stroke={N} strokeWidth="2.5" strokeLinecap="round" />
  </>),
  brush: (<>
    <rect x="12" y="8" width="26" height="16" rx="4" fill={O} fillOpacity=".35" stroke={N} strokeWidth="2.5" />
    <path d="M38 16h8v12H25v6" stroke={N} strokeWidth="3" fill="none" strokeLinejoin="round" />
    <rect x="21" y="34" width="8" height="22" rx="3" fill={N} />
  </>),
  hood: (<>
    <rect x="26" y="6" width="12" height="18" fill="#fff" stroke={N} strokeWidth="2.5" />
    <path d="M14 38l12-14h12l12 14z" fill="#fff" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <rect x="10" y="38" width="44" height="6" rx="2" fill={N} />
    <path d="M22 52c2-2 0-4 2-6M32 52c2-2 0-4 2-6M42 52c2-2 0-4 2-6" stroke={O} strokeWidth="2.2" strokeLinecap="round" fill="none" />
  </>),
  fan: (<>
    <rect x="8" y="8" width="48" height="48" rx="8" fill="#fff" stroke={N} strokeWidth="2.5" />
    <circle cx="32" cy="32" r="18" stroke={N} strokeWidth="2" fill="none" />
    {[0, 120, 240].map((a) => <path key={a} d="M32 32c0-8 4-12 10-12-1 6-4 10-10 12z" fill={O} fillOpacity=".55" transform={`rotate(${a} 32 32)`} />)}
    <circle cx="32" cy="32" r="3.5" fill={N} />
  </>),
  wheel: (<>
    <rect x="18" y="8" width="28" height="6" rx="2" fill={N} />
    <path d="M26 14l-2 12h16l-2-12" fill="#fff" stroke={N} strokeWidth="2.5" />
    <circle cx="32" cy="40" r="15" fill="#fff" stroke={N} strokeWidth="3" />
    <circle cx="32" cy="40" r="6" fill={O} fillOpacity=".4" stroke={N} strokeWidth="2" />
  </>),
  flame: (<>
    <path d="M32 6c4 10 16 14 16 30a16 16 0 0 1-32 0c0-8 4-12 8-16 0 6 2 9 5 10-1-10 0-16 3-24z" fill={O} fillOpacity=".3" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M32 30c2 4 6 6 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z" fill={O} />
  </>),
  repair: (<>
    <circle cx="38" cy="30" r="14" fill={O} fillOpacity=".2" stroke={N} strokeWidth="2.5" strokeDasharray="5 3" />
    <circle cx="38" cy="30" r="5" fill="#fff" stroke={N} strokeWidth="2.5" />
    <path d="M10 54l20-20" stroke={N} strokeWidth="6" strokeLinecap="round" />
    <path d="M24 26a9 9 0 0 1 12-10l-6 6 2 4 4 2 6-6a9 9 0 0 1-10 12z" fill="#fff" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
  </>),
  box: (<>
    <path d="M32 8l22 10v28L32 56 10 46V18z" fill="#fff" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M10 18l22 10 22-10M32 28v28" stroke={N} strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M21 13l22 10v8" stroke={O} strokeWidth="3" fill="none" />
  </>),
};

/** Just the drawing (inherits size from className). */
export function ArtIcon({ art, className }: { art: ArtKey; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden focusable="false">
      {DRAW[art]}
    </svg>
  );
}

/** Tinted tile with the illustration centred — used as an image placeholder. */
export function ArtTile({ hint, art, label, className, iconClassName }: {
  hint?: string | null; art?: ArtKey; label?: string; className?: string; iconClassName?: string;
}) {
  const key = art ?? artFor(hint);
  return (
    <div role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={cn("relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br", TINT[key], className)}>
      <div className="bg-dots absolute inset-0 opacity-60" aria-hidden />
      <ArtIcon art={key} className={cn("relative h-1/2 max-h-32 w-1/2 max-w-32 drop-shadow-sm", iconClassName)} />
    </div>
  );
}

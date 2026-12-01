import * as React from "react";
import Image from "next/image";
import { cn } from "@/lib/utils/cn";
import { mediaUrl, type MediaRef } from "@/lib/media";
import { ArtTile } from "./art";

export { ArtIcon, ArtTile, artFor, type ArtKey } from "./art";

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------
type Variant = "primary" | "accent" | "outline" | "ghost" | "danger" | "subtle";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-navy text-[var(--brand-on-navy)] shadow-sm hover:brightness-125 active:translate-y-px",
  accent: "bg-orange text-[var(--brand-on-orange)] shadow-[0_8px_20px_-8px_var(--brand-orange)] hover:brightness-105 active:translate-y-px",
  outline: "border border-border bg-surface text-foreground hover:bg-surface-muted",
  ghost: "text-foreground hover:bg-surface-muted",
  danger: "bg-danger text-white hover:opacity-90",
  subtle: "bg-surface-muted text-foreground hover:bg-border",
};
const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-4 text-[0.95rem]",
  lg: "h-12 px-6 text-base",
  icon: "h-11 w-11",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-card font-bold transition-[filter,background-color,transform,box-shadow] duration-150",
    "disabled:cursor-not-allowed disabled:opacity-50 select-none whitespace-nowrap",
    variants[variant], sizes[size], className,
  );
}

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }
>(function Button({ variant = "primary", size = "md", loading, className, children, disabled, ...props }, ref) {
  return (
    <button ref={ref} className={buttonClass(variant, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
});

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------
const control =
  "w-full rounded-card border border-border bg-surface px-3 text-[0.95rem] text-foreground placeholder:text-muted " +
  "focus:border-navy focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/30 disabled:bg-surface-muted aria-[invalid=true]:border-danger";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(control, "h-11", className)} {...props} />;
  },
);
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, rows = 4, ...props }, ref) {
    return <textarea ref={ref} rows={rows} className={cn(control, "py-2.5 leading-relaxed", className)} {...props} />;
  },
);
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    return <select ref={ref} className={cn(control, "h-11 pe-8", className)} {...props}>{children}</select>;
  },
);

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-sm font-semibold text-foreground", className)} {...props} />;
}

/** Label + control + help + error, wired with aria attributes. */
export function Field({
  label, htmlFor, error, help, required, className, children,
}: { label: React.ReactNode; htmlFor: string; error?: string; help?: React.ReactNode; required?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("mb-4", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="ms-0.5 text-danger" aria-hidden>*</span>}
      </Label>
      {children}
      {help && !error && <p id={`${htmlFor}-help`} className="mt-1 text-xs text-muted">{help}</p>}
      {error && <p id={`${htmlFor}-error`} role="alert" className="mt-1 text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

export function Checkbox({ label, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm", className)}>
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand-navy)]" {...props} />
      <span>{label}</span>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Layout & display
// ---------------------------------------------------------------------------
export function Container({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mx-auto w-full max-w-[var(--container-max)] px-4 sm:px-6", className)} {...props} />;
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-card border border-border bg-surface shadow-card", className)} {...props} />;
}

export function Badge({ className, tone = "neutral", ...props }: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "success" | "warning" | "danger" | "info" | "accent";
}) {
  const tones = {
    neutral: "bg-surface-muted text-foreground border-border",
    success: "bg-green-50 text-green-800 border-green-200",
    warning: "bg-amber-50 text-amber-900 border-amber-200",
    danger: "bg-red-50 text-red-800 border-red-200",
    info: "bg-blue-50 text-blue-800 border-blue-200",
    accent: "bg-orange-50 text-orange-900 border-orange-200",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)} {...props} />;
}

export function SectionHeading({ title, subtitle, action, className, eyebrow, as: Tag = "h2" }: {
  title: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; className?: string; eyebrow?: React.ReactNode; as?: "h1" | "h2";
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <Tag className={cn("font-extrabold text-navy", Tag === "h1" ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl")}>{title}</Tag>
        {subtitle && <p className="mt-2 max-w-2xl text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, text, action, icon }: { title: string; text?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface px-6 py-14 text-center">
      {icon && <div className="mb-3 text-steel" aria-hidden>{icon}</div>}
      <p className="text-lg font-bold text-foreground">{title}</p>
      {text && <p className="mt-1 max-w-md text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-card bg-surface-muted", className)} aria-hidden />;
}

export function Alert({ tone = "info", children, className }: { tone?: "info" | "success" | "warning" | "danger"; children: React.ReactNode; className?: string }) {
  const tones = {
    info: "border-blue-200 bg-blue-50 text-blue-900",
    success: "border-green-200 bg-green-50 text-green-900",
    warning: "border-amber-200 bg-amber-50 text-amber-950",
    danger: "border-red-200 bg-red-50 text-red-900",
  };
  return <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-card border p-4 text-sm leading-relaxed", tones[tone], className)}>{children}</div>;
}

/** Image from the media library with a neutral fallback when no photo exists yet. */
export function MediaImage({
  media, alt, className, sizes = "(max-width: 768px) 50vw, 25vw", priority, fill = true, fallbackLabel, artHint,
}: {
  media: MediaRef | null | undefined; alt?: string; className?: string; sizes?: string; priority?: boolean; fill?: boolean;
  fallbackLabel?: string;
  /** category path / name used to pick an illustration when there is no photo */
  artHint?: string | null;
}) {
  const src = mediaUrl(media?.storage_path);
  if (!src) {
    return <ArtTile hint={artHint ?? fallbackLabel ?? alt} label={fallbackLabel || alt || undefined} className={className} />;
  }
  const altText = alt ?? media?.alt_text ?? "";
  if (fill) return <Image src={src} alt={altText} fill sizes={sizes} priority={priority} className={cn("object-cover", className)} />;
  return <Image src={src} alt={altText} width={media?.width ?? 800} height={media?.height ?? 600} sizes={sizes} priority={priority} className={className} />;
}

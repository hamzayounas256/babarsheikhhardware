"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils/cn";
import type { MediaRef } from "@/lib/media";
import { MediaImage, buttonClass, Container } from "@/components/ui";

type Slide = { title: string; subtitle: string; image: MediaRef | null; ctaLabel: string | null; ctaHref: string | null };

/** Accessible slider: pause on hover/focus, respects reduced motion, keyboard-operable dots. */
export function HeroSlider({ slides, interval, label }: { slides: Slide[]; interval: number; label: string }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (paused || reduce || slides.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % slides.length), interval * 1000);
    return () => clearInterval(t);
  }, [paused, slides.length, interval]);

  return (
    <section aria-roledescription="carousel" aria-label={label} className="relative isolate overflow-hidden bg-navy text-white"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {slides.map((s, idx) => (
        <div key={idx} role="group" aria-roledescription="slide" aria-label={`${idx + 1} / ${slides.length}`} aria-hidden={idx !== i}
          className={cn("transition-opacity duration-700", idx === i ? "relative opacity-100" : "pointer-events-none absolute inset-0 opacity-0")}>
          {s.image && <div className="absolute inset-0 -z-10"><MediaImage media={s.image} alt="" priority={idx === 0} sizes="100vw" /><div className="absolute inset-0 bg-black/45" /></div>}
          <Container className="flex min-h-[22rem] flex-col justify-center py-16 sm:min-h-[28rem]">
            {s.title && (idx === 0 ? <h1 className="max-w-3xl text-4xl font-extrabold sm:text-5xl">{s.title}</h1> : <p className="max-w-3xl text-4xl font-extrabold sm:text-5xl">{s.title}</p>)}
            {s.subtitle && <p className="mt-4 max-w-2xl text-lg text-white/90">{s.subtitle}</p>}
            {s.ctaHref && s.ctaLabel && <Link href={s.ctaHref} tabIndex={idx === i ? 0 : -1} className={buttonClass("accent", "lg", "mt-8 self-start")}>{s.ctaLabel}</Link>}
          </Container>
        </div>
      ))}
      {slides.length > 1 && (
        <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
          {slides.map((_, idx) => (
            <button key={idx} type="button" onClick={() => setI(idx)} aria-label={`Show slide ${idx + 1}`} aria-current={idx === i}
              className={cn("h-3 rounded-full transition-all", idx === i ? "w-8 bg-orange" : "w-3 bg-white/60 hover:bg-white")} />
          ))}
        </div>
      )}
    </section>
  );
}

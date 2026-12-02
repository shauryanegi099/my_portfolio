"use client";

/**
 * Landing-page section header. One consistent rhythm for every section:
 *
 *   01 ─── STACK                                   (mono index + label + rule)
 *   Everything is a graph.                         (h2, display size, masked rise)
 *                              intro paragraph →   (right column on desktop)
 *
 * The rule draws in on view (scaleX), the index scrambles, the title rises.
 */
import { useRef, type ReactNode } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import SplitReveal from "./SplitReveal";
import Scramble from "./Scramble";

export default function SectionHeader({
  index,
  label,
  title,
  intro,
  aside,
  id,
}: {
  index: string;
  label: string;
  title: string;
  intro?: ReactNode;
  aside?: ReactNode;
  id?: string;
}) {
  const ruleRef = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    const rule = ruleRef.current;
    if (!rule) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from(rule, {
      scaleX: 0,
      transformOrigin: "left center",
      duration: 1.6,
      ease: "glide",
      scrollTrigger: { trigger: rule, start: "top 90%", once: true },
    });
  });

  return (
    <header className="grid grid-cols-12 gap-x-4 gap-y-8 md:gap-x-6">
      <div className="col-span-12 flex items-center gap-4 text-mute">
        <Scramble className="mono-label text-paper">{index}</Scramble>
        <span ref={ruleRef} className="h-px flex-1 bg-line-strong" aria-hidden="true" />
        <Scramble className="mono-label">{label}</Scramble>
      </div>
      <SplitReveal
        as="h2"
        id={id}
        className="col-span-12 text-display font-medium lg:col-span-8"
        type="lines"
        variant="rise"
      >
        {title}
      </SplitReveal>
      {(intro || aside) && (
        <div className="col-span-12 flex flex-col justify-end gap-4 lg:col-span-4 lg:pb-3">
          {intro && <div className="max-w-md text-lead text-fog">{intro}</div>}
          {aside}
        </div>
      )}
    </header>
  );
}

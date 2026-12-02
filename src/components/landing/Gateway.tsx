"use client";

/**
 * GATEWAY (#about-gate): the hand-off from the interface to the person.
 *
 *   /ABOUT ─────────────────────────────────────── THE HUMAN BEHIND THE CODE
 *
 *   That's the interface.
 *   Meet the person                          ·  ·    ·         ·
 *   running it.                          ·      ·  ·   ·   ·
 *   Chapter by chapter: how a Class 6 …        ·  · ·  ·
 *                                            ·   ·  · ·    ·
 *   Enter the story  →  ◄── the vanishing point sits behind the arrow
 *   ───────────────────────────────────────────────────────────────────────
 *   FIG. 5 · Points recede to a vanishing point …   dz/dt = 0.150 (vp …)
 *
 * A full-viewport scene. Behind it, FIG. 5: hundreds of points receding into a
 * one-point perspective whose vanishing point is the CTA's arrow. Hovering
 * (or focusing) the link pulls the whole field inward; clicking overdrives it
 * while the global power-cycle transition (TransitionLink) closes over it.
 *
 * The CTA speaks the page's interaction language: like the Record's metrics it
 * is set light and takes weight with attention (300 → 600), its underline
 * draws, the arrow's stroke thickens and steps forward. Magnetic on fine
 * pointers; the vanishing point follows the magnet.
 *
 * Entrance (once): the route rule draws, the title rises (SplitReveal), the
 * CTA is written left → right like a ledger row, the figure caption settles.
 * Phones: a stacked column; the CTA wraps onto two lines, the field thins.
 * Reduced motion: final layout, a still figure, no magnet.
 */
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { gateway } from "@/content/landing";
import { pages } from "@/content/site";
import { TransitionLink } from "@/components/system/PageTransition";
import Magnetic from "@/components/ui/Magnetic";
import Scramble from "@/components/ui/Scramble";
import SplitReveal from "@/components/ui/SplitReveal";
import VanishingField, { MAGNET_CLASS } from "./record/VanishingField";

export default function Gateway() {
  const root = useRef<HTMLElement>(null);
  const ctaRef = useRef<HTMLAnchorElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const q = gsap.utils.selector(section);

      const tl = gsap.timeline({ scrollTrigger: { trigger: section, start: "top 60%", once: true } });
      tl.from(q("[data-gate-rule]"), { scaleX: 0, transformOrigin: "left center", duration: 1.6, ease: "glide" }, 0)
        .from(q("[data-gate-lead]"), { opacity: 0, duration: 1.1, ease: "power2.out" }, 0.15)
        .from(q("[data-gate-sub]"), { opacity: 0, duration: 1.2, ease: "power2.out" }, 0.6)
        .fromTo(
          q("[data-gate-cta]"),
          { clipPath: "inset(-20% 100% -30% 0%)" },
          { clipPath: "inset(-20% 0% -30% 0%)", duration: 1.5, ease: "glide", clearProps: "clipPath" },
          0.7,
        )
        .from(q("[data-gate-foot-rule]"), { scaleX: 0, transformOrigin: "left center", duration: 1.6, ease: "glide" }, 0.8)
        .from(q("[data-gate-foot]"), { opacity: 0, duration: 1, stagger: 0.08, ease: "power2.out" }, 1.05);
    },
    { scope: root },
  );

  return (
    <section id="about-gate" ref={root} aria-labelledby="gate-title" className="relative isolate">
      {/* FIG. 5: the field, rising out of the ledger above and closing just
          before the footer (the vanishing point sits low, so the foot stays open) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,transparent_0%,#000_16%,#000_93%,transparent_100%)]"
      >
        <VanishingField
          className="absolute inset-0"
          hostRef={root}
          anchorRef={arrowRef}
          triggerRef={ctaRef}
          readoutRef={readoutRef}
        />
      </div>

      <div className="frame gutter relative flex min-h-[100svh] flex-col pb-6 pt-24 md:pb-8 md:pt-28">
        {/* where this leads: the route and the page's own name */}
        <div className="flex items-center gap-4">
          <Scramble className="mono-label text-paper">{pages.story.href}</Scramble>
          <span data-gate-rule="" aria-hidden="true" className="h-px flex-1 bg-line-strong" />
          <Scramble className="mono-label text-mute">{pages.story.label}</Scramble>
        </div>

        <div className="mt-[9svh] grid grid-cols-12 gap-x-4 md:mt-[11svh] md:gap-x-6">
          <p data-gate-lead="" className="col-span-12 text-lead text-mute">
            {gateway.lead}
          </p>
          <SplitReveal
            as="h2"
            id="gate-title"
            type="lines"
            variant="rise"
            className="col-span-12 mt-4 text-[length:clamp(2.6rem,12vw,4.25rem)] font-medium leading-[0.94] tracking-[-0.04em] text-balance-safe md:mt-5 md:text-display lg:col-span-10 [&>div]:-mb-[0.2em] [&>div]:pb-[0.2em]"
          >
            {gateway.title}
          </SplitReveal>
          <p
            data-gate-sub=""
            className="col-span-12 mt-7 max-w-[34ch] text-lead text-fog md:col-span-7 md:mt-9 lg:col-span-4"
          >
            {gateway.sub}
          </p>
        </div>

        {/* the CTA: the vanishing point sits behind its arrow */}
        <div data-gate-cta="" className="mt-auto pt-16 md:pt-20">
          <Magnetic strength={0.07} className={MAGNET_CLASS}>
            <TransitionLink
              ref={ctaRef}
              href={pages.story.href}
              className="group block text-[length:clamp(3rem,15vw,5.25rem)] font-light leading-[0.95] tracking-[-0.045em] text-paper outline-offset-[0.15em] transition-[font-weight] duration-700 ease-glide hover:font-semibold focus-visible:font-semibold md:text-hero"
            >
              {/* underline: a background on the inline text, so it follows wrapped lines;
                  it sits just under the descenders (content box top + 1.24em) */}
              <span
                className="bg-no-repeat transition-[background-size] duration-700 ease-glide [--u:0%] [box-decoration-break:clone] [-webkit-box-decoration-break:clone] group-hover:[--u:100%] group-focus-visible:[--u:100%]"
                style={{
                  backgroundImage: "linear-gradient(currentColor, currentColor)",
                  backgroundPosition: "0 1.24em",
                  backgroundSize: "var(--u) max(1px, 0.03em)",
                }}
              >
                {gateway.cta}
              </span>{" "}
              <span
                ref={arrowRef}
                aria-hidden="true"
                className="inline-block align-[-0.02em] text-fog transition-[transform,color] duration-700 ease-glide group-hover:translate-x-[0.14em] group-hover:text-violet-hi group-focus-visible:translate-x-[0.14em] group-focus-visible:text-violet-hi"
              >
                <svg
                  viewBox="0 0 48 48"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="square"
                  className="block h-[0.66em] w-[0.66em] overflow-visible [stroke-width:4.6] transition-[stroke-width] duration-700 ease-glide group-hover:[stroke-width:8] group-focus-visible:[stroke-width:8]"
                >
                  <path d="M3 24H43M27 8l16 16-16 16" />
                </svg>
              </span>
            </TransitionLink>
          </Magnetic>
        </div>

        {/* status bar: the figure, and its live readout */}
        <div className="relative mt-10 grid grid-cols-12 gap-x-4 gap-y-1.5 pt-4 md:mt-14 md:gap-x-6">
          <span data-gate-foot-rule="" aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-line-strong" />
          <p
            data-gate-foot=""
            className="col-span-12 font-mono text-meta tracking-[0.01em] text-mute lg:col-span-6"
          >
            <span className="mono-label text-paper">Fig. 5</span>
            <span aria-hidden="true" className="px-2 text-dim">
              ·
            </span>
            Points recede to a vanishing point behind the link.
            <span className="pointer-coarse:hidden"> Hover it to pull them in.</span>
          </p>
          <p
            data-gate-foot=""
            aria-hidden="true"
            className="col-span-12 whitespace-pre font-mono text-meta tracking-[0.01em] text-fog lg:col-span-6 lg:text-right"
          >
            <span ref={readoutRef} className="tnum">
              dz/dt = 0.160  (vp 0.00, 0.00)
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}

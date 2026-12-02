"use client";

/**
 * End credits, in the grammar of a film's: the title in small mono caps, then
 * role / value pairs on a centre axis (role right-aligned in mono, value
 * left-aligned in Host Grotesk), then one line of fine print.
 *
 *                 THE STORY OF A BUILDER
 *
 *   DESIGNED AND ENGINEERED BY   Shaurya Negi
 *                       SET IN   Host Grotesk, Geist Mono
 *                   BUILT WITH   Next.js, GSAP, Three.js
 *                     RENDERED   Live, in your browser
 *                                26,000 particles        <- live, from the film
 *
 *     No footage. Every frame on this page is computed as you scroll.
 *
 * Every line is a fact about this page itself and comes from content
 * (story.ts -> next.credits). The one computed line is the particle count of
 * the film on THIS device (stageBus.particles), read when the credits come
 * into view and written straight to the DOM; with no film (no WebGL) that
 * line is taken out entirely.
 *
 * It is a roll because the page scrolls: nothing here moves by itself except
 * each row's arrival, a masked rise while the role's tracking settles toward
 * the axis (per-letter transforms driven by one custom property: no reflow).
 * Below md the pairs stack on the axis instead of straddling it.
 * Reduced motion: everything is simply there.
 */
import { useRef, type CSSProperties } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { next } from "@/content/story";
import { stageBus } from "../stage/stageBus";

const credits = next.credits;

/** extra tracking (em) a line arrives with, before it settles */
const OPEN_TITLE = 0.5;
const OPEN_ROLE = 0.3;

/** one letter of a tracked mono line: shifted by its index × the line's --tr */
const LETTER = "inline-block [transform:translateX(calc(var(--k)*var(--tr,0)*1em))]";
/** centred lines open about their middle; roles open away from the axis from md up */
const FROM_CENTRE = "[--k:var(--c)]";
const FROM_AXIS = "[--k:var(--c)] md:[--k:calc(var(--r)*-1)]";

/**
 * A mono line whose tracking can be animated without reflow. The real text is
 * there once for assistive tech; the letters are decoration. Geist Mono has
 * no kerning, so splitting it loses nothing.
 */
function Tracked({ text, open, anchor }: { text: string; open: number; anchor: "centre" | "axis" }) {
  const chars = Array.from(text);
  const last = chars.length - 1;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" data-credit-rise="" data-credit-tracked={open} className="block whitespace-nowrap">
        {chars.map((ch, i) => (
          <span
            key={i}
            className={`${LETTER} ${anchor === "axis" ? FROM_AXIS : FROM_CENTRE}`}
            style={{ "--c": i - last / 2, "--r": last - i } as CSSProperties}
          >
            {ch === " " ? " " : ch}
          </span>
        ))}
      </span>
    </>
  );
}

export default function Credits() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const q = gsap.utils.selector(el) as (s: string) => HTMLElement[];

      /* the live line: how many particles this device's film is made of */
      const cell = q("[data-credit-particles]")[0];
      const out = cell?.querySelector<HTMLElement>("[data-credit-rise]");
      const format = new Intl.NumberFormat("en-US");
      let remeasure: gsap.core.Tween | null = null;
      const sync = () => {
        if (!cell || !out) return;
        const count = stageBus.particles;
        if (count > 0) out.textContent = `${format.format(count)} ${credits.particles}`;
        const hide = !(count > 0);
        if (cell.hidden !== hide) {
          // the line's box comes or goes while it is still off screen: re-measure what follows
          cell.hidden = hide;
          remeasure?.kill();
          remeasure = gsap.delayedCall(0.05, () => ScrollTrigger.refresh());
        }
      };
      ScrollTrigger.create({
        trigger: el,
        start: "top bottom",
        end: "bottom top",
        onEnter: sync,
        onEnterBack: sync,
      });

      /* the roll: each row arrives once */
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        q("[data-credit-row]").forEach((row) => {
          const rises = Array.from(row.querySelectorAll<HTMLElement>("[data-credit-rise]"));
          const tracked = rises.filter((r) => r.dataset.creditTracked);
          gsap.set(rises, { yPercent: 120 });
          tracked.forEach((t) => gsap.set(t, { "--tr": Number(t.dataset.creditTracked) }));
          ScrollTrigger.create({
            trigger: row,
            // as it clears the bottom of the frame (the matte covers the last 8.5%)
            start: "top 90%",
            once: true,
            onEnter: () => {
              gsap.to(rises, { yPercent: 0, duration: 1.15, ease: "glide", stagger: 0.07 });
              gsap.to(tracked, { "--tr": 0, duration: 1.7, ease: "glide" });
            },
          });
        });
      });

      return () => {
        remeasure?.kill();
        mm.revert();
      };
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      data-next-credits=""
      role="group"
      aria-labelledby="ch-next-credits"
      className="gutter relative pb-[12svh] pt-[22svh] lg:pb-[22vh] lg:pt-[30vh]"
    >
      <div className="frame">
        <h3
          id="ch-next-credits"
          data-credit-row=""
          className="overflow-y-clip text-center font-mono text-meta uppercase tracking-[0.18em] text-paper"
        >
          <Tracked text={credits.title} open={OPEN_TITLE} anchor="centre" />
        </h3>

        <dl className="mt-[5.5vh] grid gap-y-[1.375rem] md:mt-[7vh] md:gap-y-[2.4vh]">
          {credits.rows.map((row, i) => (
            <div
              key={row.role}
              data-credit-row=""
              className="grid justify-items-center gap-y-2 md:grid-cols-2 md:items-baseline md:justify-items-stretch md:gap-x-10 md:gap-y-[1.2vh]"
            >
              <dt className="mono-label overflow-y-clip text-mute md:text-right">
                <Tracked text={row.role} open={OPEN_ROLE} anchor="axis" />
              </dt>
              <dd className="overflow-y-clip pb-[0.16em] text-center text-lead text-paper md:text-left">
                <span data-credit-rise="" className="block">
                  {row.value}
                </span>
              </dd>
              {i === credits.rows.length - 1 ? (
                // filled in from the running film (see sync); reserves its line so nothing moves when it is
                <dd
                  data-credit-particles=""
                  className="tnum overflow-y-clip pb-[0.16em] text-center text-lead text-fog md:col-start-2 md:text-left"
                >
                  <span data-credit-rise="" className="block">
                    {" "}
                  </span>
                </dd>
              ) : null}
            </div>
          ))}
        </dl>

        <p
          data-credit-row=""
          data-credit-note=""
          className="mx-auto mt-[5.5vh] max-w-[34ch] overflow-y-clip text-center mono-text text-fog text-balance-safe md:mt-[7vh] md:max-w-none"
        >
          <span data-credit-rise="" className="block">
            {credits.note}
          </span>
        </p>
      </div>
    </div>
  );
}

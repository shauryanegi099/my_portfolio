"use client";

/**
 * CHAPTER 05: WHAT'S NEXT?  (#ch-next) — staged as the end of a film.
 *
 * No ChapterTitle here: the ending stages itself.
 *   1. NextStatement  the chapter line + the h2, executed word by word with
 *                     scroll (sticky on desktop)
 *   -- the ending wrapper: one sticky scope that lasts to the end of the page --
 *   2. Finale         "The system is still running." boots letter by letter
 *                     (dot, one shockwave), then HOLDS: it is a sticky stage,
 *                     so the sentence stays still while the film pulls back
 *   3. (the hold)     an empty stretch of scroll: the stillness the page earned
 *   4. Connect        "Open a connection." rises in front of the sentence,
 *                     which recedes to a ghost behind it (see Finale)
 *   5. Credits        the end credits roll (the ghost has dissolved by then)
 *   6. FinalStrip     the process table. The last frame.
 *
 * Two things are conducted here, in one place, from ScrollTrigger positions
 * measured at refresh (scrolling never reads layout):
 *
 * THE MATTE  stageBus.matte = 1 from the moment the finale boots to the end of
 *            the page: the letterbox closes for the ending and stays closed.
 *            It reopens only if the viewer scrolls back above the finale.
 * THE FILM   stageBus.dim, tweened between zones, never per frame:
 *              statement 0.55  the film recedes while the sentence executes
 *              finale    1.00  the network comes back as the system boots
 *              connect   0.60  it settles so the links stay legible
 *              credits   0.25  it goes down behind the roll, like a house light
 *              last      1.00  it comes back, alone, for the last frame
 *            Reduced motion: same zones (legibility), a short fade between.
 */
import { useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { stageBus } from "./stage/stageBus";
import NextStatement from "./next/NextStatement";
import Finale from "./next/Finale";
import Connect from "./next/Connect";
import Credits from "./next/Credits";
import FinalStrip from "./next/FinalStrip";

const DIM_STATEMENT = 0.55;
const DIM_FINALE = 1;
const DIM_CONNECT = 0.6;
const DIM_CREDITS = 0.25;
/** the last frame: full on desktop; a touch lower where the strip sits on the network (narrow screens) */
const dimLast = () => (window.innerWidth >= 1024 ? 1 : 0.85);

export default function ChapterNext() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      const ending = section.querySelector<HTMLElement>("[data-next-ending]");
      const line = section.querySelector<HTMLElement>("[data-finale-line]");
      const connect = section.querySelector<HTMLElement>("[data-next-connect]");
      const credits = section.querySelector<HTMLElement>("[data-next-credits]");
      const note = section.querySelector<HTMLElement>("[data-credit-note]");
      if (!ending || !line || !connect) return;

      const mm = gsap.matchMedia();
      mm.add(
        { motion: "(prefers-reduced-motion: no-preference)", reduce: "(prefers-reduced-motion: reduce)" },
        (ctx) => {
          const { reduce } = ctx.conditions as { reduce: boolean };

          // Where the finale boots: the sentence's centre at 62% of the screen.
          // With motion it sits mid-way down a sticky 100svh stage whose natural
          // top is the wrapper's top (sticky boxes cannot be measured once they
          // stick); under reduced motion it is in plain flow.
          const boot = reduce ? { trigger: line, start: "center 62%" } : { trigger: ending, start: "top 12%" };

          /* ------------------------------ the matte ------------------------------ */
          // Other film moments own the letterbox elsewhere on the page, so only
          // ever hand back what was taken here.
          let closed = false;
          let claim: gsap.core.Tween | null = null;
          const close = () => {
            closed = true;
            stageBus.matte = 1;
            // A jump from far above (the End key) lands here while the scrubbed
            // writers of earlier moments are still catching up and writing their
            // own value: keep the claim for two seconds, then let it be.
            claim?.kill();
            claim = gsap.to(
              {},
              {
                duration: 2,
                onUpdate: () => {
                  if (closed && stageBus.matte !== 1) stageBus.matte = 1;
                },
              },
            );
          };
          const open = () => {
            claim?.kill();
            if (!closed) return;
            closed = false;
            stageBus.matte = 0;
          };
          ScrollTrigger.create({
            ...boot,
            end: "max",
            onEnter: close,
            onEnterBack: close,
            // no onLeave: the page ends inside this range and the bars stay closed
            onLeaveBack: open,
            onRefresh: (self) => (self.scroll() >= self.start ? close() : open()),
          });

          /* --------------------------- the film's brightness --------------------------- */
          // (reduced motion keeps the zones, so the links and the credits stay
          // readable over the frozen film, but changes level with a short fade)
          let current = -1;
          let dimTween: gsap.core.Tween | null = null;
          const dimTo = (v: number) => {
            if (v === current) return;
            current = v;
            dimTween = gsap.to(stageBus, {
              dim: v,
              duration: reduce ? 0.4 : 1.6,
              ease: reduce ? "power1.out" : "glide",
              // takes over `dim` from any tween still running on the bus (another
              // chapter handing the film back) without touching its other values
              overwrite: "auto",
            });
          };

          // zone boundaries (positions only), in document order
          const marks: [ScrollTrigger, number | (() => number)][] = [
            [ScrollTrigger.create(boot), DIM_FINALE],
            [ScrollTrigger.create({ trigger: connect, start: "top 90%" }), DIM_CONNECT],
          ];
          if (credits) marks.push([ScrollTrigger.create({ trigger: credits, start: "top 62%" }), DIM_CREDITS]);
          // the film comes back as the last line of the roll leaves the frame
          if (note) marks.push([ScrollTrigger.create({ trigger: note, start: "top 24%" }), dimLast]);
          const zone = (scroll: number) => {
            let v = DIM_STATEMENT;
            for (const [mark, value] of marks) {
              if (scroll >= mark.start) v = typeof value === "number" ? value : value();
            }
            return v;
          };

          ScrollTrigger.create({
            trigger: section,
            start: "top 60%",
            end: "max",
            onEnter: (self) => dimTo(zone(self.scroll())),
            onEnterBack: (self) => dimTo(zone(self.scroll())),
            // only leaving upward hands the film back; the page ends inside this range
            onLeaveBack: () => dimTo(1),
            onUpdate: (self) => {
              if (self.progress > 0) dimTo(zone(self.scroll()));
            },
          });

          return () => {
            open();
            dimTween?.kill();
            stageBus.dim = 1;
          };
        },
      );

      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    // desktop: rises under the tail Chapter 04 keeps for its exit (see ChapterRecord)
    <section
      ref={root}
      id="ch-next"
      aria-labelledby="ch-next-title"
      className="relative motion-safe:[.js_&]:lg:-mt-[45vh]"
    >
      <NextStatement />
      {/* One sticky scope to the end of the page: the finale's stage is pinned
          inside it by CSS alone and everything after rises in front of it. On
          desktop it starts under the tail of the statement's own hold. (The
          sticky staging is scoped to html.js + motion: without the script that
          makes the sentence recede, everything is plain flow.) */}
      <div
        data-next-ending=""
        className="relative motion-safe:[.js_&]:-mt-[10svh] motion-safe:[.js_&]:lg:-mt-[22vh]"
      >
        <Finale />
        {/* THE HOLD: scroll with nothing in front of the sentence */}
        <div
          aria-hidden="true"
          className="hidden motion-safe:[.js_&]:block motion-safe:[.js_&]:h-[18svh] motion-safe:[.js_&]:lg:h-[62vh]"
        />
        <Connect />
        <Credits />
        <FinalStrip />
      </div>
    </section>
  );
}

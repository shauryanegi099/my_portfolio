"use client";

/**
 * Chapter 05 opener: the mono chapter line + the statement (the chapter h2).
 *
 * The two sentences are "executed" word by word with scroll: every word waits
 * at 12% opacity, lights violet as the scroll reaches it (the instruction
 * being run), then settles. The past sentence settles to fog, the future one
 * to paper, so the final state reads as a quiet before / after.
 *
 * Desktop: a 125vh track. The block rises into the middle of the screen, is
 * CSS-sticky for the last ~25vh, then leaves. The execution starts while it
 * rises (first line ~3/4 down the screen) and is mapped so the last word lands
 * while the block still holds; the settle runs out as it leaves (~30px of
 * scroll per word at 1440x900). Phone / tablet: no sticky, scrubbed in passing.
 * (The film recedes meanwhile; that choreography lives in ChapterNext.)
 * Reduced motion: words static in their final colours, no dim, no sticky hold.
 */
import { Fragment, useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { chapters, next } from "@/content/story";
import { createNumeral } from "../slate/numeral";

const PAPER = "#ecebe6";
const FOG = "#b4b3ae";
const VIOLET_HI = "#b6abff";

export default function NextStatement() {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const chapter = chapters[4];
  const lines = next.lines.map((l) => l.split(" "));

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const q = gsap.utils.selector(el) as (s: string) => HTMLElement[];
      const mm = gsap.matchMedia();

      /* the chapter numeral, as on every slate (see ChapterTitle). Here there
         is no fly-through: the sentence is the scene, so the echoes only come
         a little way forward while it executes. */
      const host = stage.current;
      const cv = canvas.current;
      const numeral = host && cv ? createNumeral(cv, host, chapter.index) : null;
      const ro = numeral && host ? new ResizeObserver(() => numeral.resize()) : null;
      if (ro && host) ro.observe(host);
      const depth = { enter: 0, fly: 0 };
      const drawNumeral = () => numeral?.draw(depth.enter, depth.fly);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) numeral?.draw(1, 0);

      mm.add(
        {
          // gsap.matchMedia only runs the setup while at least one condition
          // matches: `compact` is there so phones and tablets get theirs too
          desktop: "(min-width: 1024px)",
          compact: "(max-width: 1023.98px)",
          reduce: "(prefers-reduced-motion: reduce)",
        },
        (ctx) => {
          const { desktop, reduce } = ctx.conditions as { desktop: boolean; reduce: boolean };
          if (reduce) return;

          gsap.to(depth, {
            enter: 1,
            duration: 2.8,
            ease: "power2.out",
            onUpdate: drawNumeral,
            scrollTrigger: { trigger: el, start: "top 78%", once: true },
          });
          gsap.fromTo(
            depth,
            { fly: 0 },
            {
              fly: 0.26,
              ease: "none",
              onUpdate: drawNumeral,
              scrollTrigger: { trigger: el, start: "top 45%", end: "bottom 30%", scrub: 0.9 },
            },
          );

          /* chapter line: index counts 00 -> 05, rule draws (mirrors ChapterTitle) */
          const label = q("[data-next-label]")[0];
          const idx = q("[data-next-idx]")[0];
          const rule = q("[data-next-rule]")[0];
          if (label && idx && rule) {
            const target = parseInt(chapter.index, 10);
            const counter = { v: 0 };
            idx.textContent = "00";
            gsap.to(counter, {
              v: target,
              duration: 1.2,
              ease: "power2.out",
              scrollTrigger: { trigger: label, start: "top 88%", once: true },
              onUpdate: () => {
                idx.textContent = String(Math.round(counter.v)).padStart(2, "0");
              },
            });
            gsap.from(rule, {
              scaleX: 0,
              transformOrigin: "left center",
              duration: 1.8,
              ease: "glide",
              scrollTrigger: { trigger: label, start: "top 88%", once: true },
            });
          }

          /* the sentence, executed word by word (scrubbed). Desktop: the range
             runs from the rise to 20vh past the sticky hold ("bottom bottom"),
             so with the tail below every word is lit before the block moves */
          const words = q("[data-word]");
          const STEP = 0.5;
          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: el,
              start: desktop ? "top 45%" : "top 78%",
              end: desktop ? "bottom 80%" : "bottom 48%",
              scrub: 0.9,
            },
          });
          words.forEach((w, i) => {
            const settle = w.dataset.line === "0" ? FOG : PAPER;
            tl.fromTo(
              w,
              { opacity: 0.12, color: PAPER },
              { opacity: 1, color: VIOLET_HI, duration: 0.6 },
              i * STEP,
            ).to(w, { color: settle, duration: 1.4 }, i * STEP + 0.6);
          });
          tl.to({}, { duration: 2.2 }); // tail: the lit sentence holds, then leaves still

          return () => {
            if (idx) idx.textContent = chapter.index;
          };
        },
      );

      return () => {
        mm.revert();
        ro?.disconnect();
        numeral?.dispose();
      };
    },
    { scope: root },
  );

  return (
    // the sticky hold only exists to let the sentence execute: reduced motion gets plain flow
    <div ref={root} className="relative motion-safe:lg:h-[125vh]">
      <div
        ref={stage}
        className="gutter relative overflow-clip pb-10 pt-32 md:pt-40 lg:py-[20vh] motion-safe:lg:sticky motion-safe:lg:top-0 motion-safe:lg:flex motion-safe:lg:h-[100svh] motion-safe:lg:items-center motion-safe:lg:py-0"
      >
        <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
        <div className="frame relative">
          <div data-next-label="" className="mb-8 flex items-center gap-4 text-mute md:mb-12">
            <span className="mono-label text-paper">
              Chapter{" "}
              <span data-next-idx="" className="tnum">
                {chapter.index}
              </span>
            </span>
            <span data-next-rule="" aria-hidden="true" className="h-px w-16 bg-line-strong md:w-40" />
            <span className="mono-label">{chapter.label}</span>
          </div>

          <h2 id="ch-next-title" className="max-w-[15em] text-display font-medium">
            <span className="sr-only">{next.lines.join(" ")}</span>
            {lines.map((words, li) => (
              <span
                key={li}
                aria-hidden="true"
                className={`block text-balance-safe ${li === 0 ? "text-fog" : "mt-[0.32em] text-paper"}`}
              >
                {words.map((w, wi) => (
                  <Fragment key={wi}>
                    <span data-word="" data-line={li}>
                      {w}
                    </span>
                    {wi < words.length - 1 ? " " : null}
                  </Fragment>
                ))}
              </span>
            ))}
          </h2>
        </div>
      </div>
    </div>
  );
}

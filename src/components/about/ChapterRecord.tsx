"use client";

/**
 * CHAPTER 04: PROOF OF WORK  (#ch-record)
 *
 * The stillness after the Lazybull climax. Restrained, typographic.
 *
 * Desktop (>= 1024px): a sticky split. Left (7/12) a CSS-sticky, full-height
 * panel holds the active metric as one enormous glyph; right (5/12) the five
 * achievements scroll past, ~55vh each. When an item crosses the reading line
 * (50% of the viewport) it becomes active:
 *   - the glyph swaps with a masked odometer roll (direction-aware), then its
 *     weight settles 300 -> 600 (Host Grotesk is uniwidth: nothing reflows)
 *   - the category label re-decodes, the N / 05 digit rolls
 *   - the other items recede to 18% opacity
 *   - stageBus.focus = i brightens one constellation anchor (-1 on leaving)
 * Sticky is plain CSS (robust with Lenis; nothing to pin or re-measure).
 *
 * THE EXIT (desktop). The chapter does not just scroll off. When the last
 * item leaves the reading line the instrument clears itself while it is still
 * pinned: the glyph and its index roll out of their masks, the labels go and
 * the hairline retracts, so Chapter 05's line arrives into an empty frame.
 * (The list keeps 60vh of tail for that, and ChapterNext overlaps the same
 * stretch, so the page is no longer for it.) Scrolling back rolls it in again.
 *
 * Below 1024px: items stack with their metric large above the text; each
 * metric rolls up out of its mask once and gains weight.
 * Reduced motion: no rolls, no dimming, final weights; swaps are instant.
 */
import { useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { chapters, record } from "@/content/story";
import { ACHIEVEMENTS } from "@/content/achievements";
import ChapterTitle from "./ChapterTitle";
import { stageBus } from "./stage/stageBus";
import RecordGlyphPanel from "./record/RecordGlyphPanel";
import RecordEntry from "./record/RecordEntry";
import { alignOptically, OFF, parkCells, rollIn, rollOut, type RollDir } from "./record/roll";

const DIM = 0.18;
const LIGHT = 300;
const HEAVY = 600;
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export default function ChapterRecord() {
  const root = useRef<HTMLElement>(null);
  const chapter = chapters[3];

  useGSAP(
    () => {
      const rootEl = root.current;
      if (!rootEl) return;
      const q = gsap.utils.selector(rootEl) as (s: string) => HTMLElement[];
      const items = q("[data-rec-item]");
      if (!items.length) return;

      // optical left edge for the display glyphs, once the face is in
      let cancelled = false;
      const align = () => {
        if (!cancelled) alignOptically(rootEl, HEAVY);
      };
      if (document.fonts?.status === "loaded") align();
      else document.fonts?.ready.then(align);

      const mm = gsap.matchMedia();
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
          const triggers: ScrollTrigger[] = [];
          let active = -1;

          /* Deactivate only if, after this frame's updates, no item is active
             (crossing a boundary fires the old item's toggle before the new).
             Runs inside this context so whatever it starts is reverted with it. */
          const settleNone = (onNone: () => void) =>
            gsap.delayedCall(0, () => {
              if (!triggers.some((t) => t.isActive)) ctx.add(onNone);
            });
          /** true once the scroll is past the last item's reading range */
          const pastEnd = () => (triggers[triggers.length - 1]?.progress ?? 0) >= 1;

          if (desktop) {
            /* ---------------------------- sticky split ---------------------------- */
            const glyphs = q("[data-glyph]");
            const glyphCells = glyphs.map((g) => Array.from(g.querySelectorAll("[data-cell]")));
            const digits = q("[data-idx-digit]");
            const cat = q("[data-glyph-cat]")[0];
            const rule = q("[data-glyph-rule]")[0];
            const meta = q("[data-glyph-meta]")[0];
            let shown = 0;
            let cleared = false;

            // (re)start from item 0, e.g. after a breakpoint change reverted the context
            if (cat) cat.textContent = ACHIEVEMENTS[0].category;
            glyphs.forEach((g, i) => {
              gsap.set(g, { visibility: "visible", fontWeight: reduce ? HEAVY : LIGHT });
              if (i !== 0) parkCells(glyphCells[i], 1);
            });
            digits.forEach((d, i) => {
              gsap.set(d, { visibility: "visible" });
              if (i !== 0) gsap.set(d, { yPercent: OFF });
            });

            if (!reduce) {
              gsap.set(items, { opacity: DIM });
              if (rule) {
                gsap.from(rule, {
                  scaleX: 0,
                  duration: 1.6,
                  ease: "glide",
                  scrollTrigger: { trigger: rule, start: "top 92%", once: true },
                });
              }
            }

            /* THE EXIT: the readout clears itself (see the header). `instant`
               is for a context that starts while the page is already below. */
            const clear = (instant = false) => {
              if (cleared || reduce) return;
              cleared = true;
              if (instant) {
                parkCells(glyphCells[shown], -1);
                gsap.set(digits[shown], { yPercent: -OFF });
                if (meta) gsap.set(meta, { opacity: 0 });
                if (rule) gsap.set(rule, { scaleX: 0, transformOrigin: "right center" });
                return;
              }
              rollOut(glyphCells[shown], 1);
              rollOut([digits[shown]], 1);
              if (meta) gsap.to(meta, { opacity: 0, duration: 0.45, ease: "power2.out", overwrite: "auto" });
              // the hairline leaves the way it travels: its tail runs out to the right
              if (rule) {
                gsap.to(rule, { scaleX: 0, transformOrigin: "right center", duration: 0.9, ease: "glide", overwrite: "auto" });
              }
            };
            /** leave the cleared state; returns whether the readout was empty */
            const restore = () => {
              if (!cleared) return false;
              cleared = false;
              if (meta) gsap.to(meta, { opacity: 1, duration: 0.8, ease: "glide", overwrite: "auto" });
              if (rule) {
                gsap.to(rule, { scaleX: 1, transformOrigin: "right center", duration: 1.3, ease: "glide", overwrite: "auto" });
              }
              return true;
            };

            const show = (i: number, dir: RollDir, fromEmpty = false) => {
              if (i === shown) return;
              const prev = shown;
              shown = i;
              const next = ACHIEVEMENTS[i];
              if (reduce) {
                gsap.set(glyphCells[prev], { yPercent: OFF });
                gsap.set(glyphCells[i], { yPercent: 0 });
                gsap.set(digits[prev], { yPercent: OFF });
                gsap.set(digits[i], { yPercent: 0 });
                if (cat) cat.textContent = next.category;
                return;
              }
              // (an emptied readout has nothing left to roll out)
              if (!fromEmpty) {
                rollOut(glyphCells[prev], dir);
                rollOut([digits[prev]], dir);
              }
              rollIn(glyphCells[i], dir);
              rollIn([digits[i]], dir, 0.12);
              gsap.fromTo(
                glyphs[i],
                { fontWeight: LIGHT },
                { fontWeight: HEAVY, duration: 1.5, delay: 0.18, ease: "swift", overwrite: "auto" },
              );
              if (cat) {
                gsap.to(cat, {
                  duration: 0.8,
                  ease: "none",
                  overwrite: true,
                  scrambleText: { text: next.category, chars: UPPER, speed: 0.5 },
                });
              }
            };

            const activate = (i: number, dir: RollDir) => {
              if (i === active) return;
              active = i;
              stageBus.focus = i;
              if (!reduce) {
                items.forEach((el, j) =>
                  gsap.to(el, { opacity: j === i ? 1 : DIM, duration: 0.7, ease: "glide", overwrite: "auto" }),
                );
              }
              const wasEmpty = restore();
              if (i !== shown) show(i, dir, wasEmpty);
              else if (!reduce) {
                if (wasEmpty) {
                  rollIn(glyphCells[i], dir);
                  rollIn([digits[i]], dir, 0.12);
                }
                gsap.to(glyphs[i], { fontWeight: HEAVY, duration: 1.5, ease: "swift", overwrite: "auto" });
              }
            };

            const deactivate = () => {
              if (active === -1) return;
              active = -1;
              stageBus.focus = -1;
              if (!reduce) {
                gsap.to(items, { opacity: DIM, duration: 0.7, ease: "glide", overwrite: "auto" });
                gsap.to(glyphs[shown], { fontWeight: LIGHT, duration: 1.2, ease: "swift", overwrite: "auto" });
              }
              // left through the end of the list (not back up through its start)
              if (pastEnd()) clear();
            };

            items.forEach((el, i) => {
              triggers.push(
                ScrollTrigger.create({
                  trigger: el,
                  start: "top 50%",
                  end: "bottom 50%",
                  onToggle: (self) => {
                    if (self.isActive) activate(i, self.direction < 0 ? -1 : 1);
                    else settleNone(deactivate);
                  },
                  // a jump straight past the list (End key, the chapter rail) never
                  // toggles anything: the readout still has to end up empty
                  onLeave:
                    i === items.length - 1
                      ? () =>
                          settleNone(() => {
                            if (pastEnd()) clear();
                          })
                      : undefined,
                }),
              );
            });

            // a context that starts with the page already below the chapter starts empty
            gsap.delayedCall(0.1, () => {
              if (active === -1 && pastEnd()) ctx.add(() => clear(true));
            });
          } else {
            /* ------------------------- stacked (tablet / phone) ------------------------- */
            items.forEach((el, i) => {
              const metric = el.querySelector<HTMLElement>("[data-rec-metric]");
              const cells = metric ? Array.from(metric.querySelectorAll("[data-cell]")) : [];
              const rule = el.querySelector<HTMLElement>("[data-rec-rule]");

              if (!reduce && metric) {
                parkCells(cells, 1);
                gsap.set(metric, { fontWeight: LIGHT });
                if (rule) gsap.set(rule, { scaleX: 0 });
                ScrollTrigger.create({
                  trigger: el,
                  start: "top 80%",
                  once: true,
                  onEnter: () => {
                    gsap.to(cells, { yPercent: 0, duration: 1.2, ease: "glide", stagger: 0.06, overwrite: true });
                    gsap.to(metric, { fontWeight: HEAVY, duration: 1.6, delay: 0.25, ease: "swift" });
                    if (rule) gsap.to(rule, { scaleX: 1, duration: 1.4, ease: "glide" });
                  },
                });
              }

              triggers.push(
                ScrollTrigger.create({
                  trigger: el,
                  start: "top 60%",
                  end: "bottom 60%",
                  onToggle: (self) => {
                    if (self.isActive) {
                      active = i;
                      stageBus.focus = i;
                    } else {
                      settleNone(() => {
                        active = -1;
                        stageBus.focus = -1;
                      });
                    }
                  },
                }),
              );
            });
          }

          return () => {
            if (active !== -1) stageBus.focus = -1;
          };
        },
      );

      return () => {
        cancelled = true;
        mm.revert();
        stageBus.focus = -1;
      };
    },
    { scope: root },
  );

  return (
    <section id="ch-record" ref={root} className="relative">
      <ChapterTitle chapter={chapter}>
        <p className="max-w-[30ch] text-statement text-fog">{record.intro}</p>
      </ChapterTitle>

      <div className="gutter">
        <div className="frame grid grid-cols-12 gap-x-4 md:gap-x-6">
          <div className="hidden lg:col-span-7 lg:block">
            <RecordGlyphPanel items={ACHIEVEMENTS} />
          </div>
          {/* desktop: 60vh of tail keeps the panel pinned while it clears (ChapterNext overlaps most of it) */}
          <ol className="col-span-12 pb-[12vh] lg:col-span-5 lg:col-start-8 lg:py-[15vh] motion-safe:[.js_&]:lg:pb-[60vh]">
            {ACHIEVEMENTS.map((a, i) => (
              <RecordEntry key={a.id} item={a} index={i} chapterIndex={chapter.index} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

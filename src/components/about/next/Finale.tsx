"use client";

/**
 * The finale: "The system is still running." set enormous, fitted to the
 * full measure (two lines from md, three on phones), Host Grotesk 600.
 *
 * BOOT    Before it boots the sentence is a faint ghost (an unlit display).
 *         As it arrives, letters boot one by one, left to right: a short
 *         violet scramble, then the letter lands in paper while its weight
 *         climbs 300 -> 600 (uniwidth face: no reflow). The full stop is the
 *         live status dot: it powers on last, in signal green, and the
 *         particle network behind takes one shockwave (stageBus.pulse(1)).
 *         One shot: it never replays.
 * HOLD    This element is a CSS-sticky, full-height stage inside the
 *         chapter's ending wrapper (see ChapterNext), so once the sentence has
 *         booted it simply stays where it is: nothing in the DOM moves while
 *         the film pulls back behind it. Plain CSS, no GSAP pin.
 * RECEDE  Everything else on this page leaves by coming toward the camera and
 *         passing it. This is the one thing that moves AWAY: as "Open a
 *         connection." rises in front of it, the sentence scales down, its
 *         tracking opens and its letters fall back to a ghost. The dot dims
 *         less and keeps pulsing. Scrubbed, so it reverses exactly. The ghost
 *         dissolves as the credits' title comes up (on narrow screens sooner:
 *         before the full-width links reach it).
 *
 * (From md up the size is also capped at 36svh so the two lines always fit
 * between the letterbox bars on short, wide windows.)
 *
 * Letters are width-locked to their kerned advances (see fitLines.ts) so the
 * split text keeps the typeface's kerning and scramble glyphs never reflow.
 * The tracking is one custom property on the paragraph (--track, in em) that
 * every letter multiplies by its own index (--k): transforms only.
 * Reduced motion: the sentence and its dot are simply there, in normal flow;
 * no sticky, no pulse, no recede.
 */
import { Fragment, useRef, type CSSProperties } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { next } from "@/content/story";
import { stageBus } from "../stage/stageBus";
import { balanceWords, longestLine, measureAdvances, trackIndices } from "./fitLines";

const WORDS = next.finale.split(" ");
const BREAKS_WIDE = balanceWords(WORDS, 2); // >= md
const BREAKS_NARROW = balanceWords(WORDS, 3); // phones
const ENDS_WITH_STOP = next.finale.trim().endsWith(".");
/** per word, per character: tracking index in each layout (see trackIndices) */
const K_WIDE = trackIndices(WORDS, BREAKS_WIDE);
const K_NARROW = trackIndices(WORDS, BREAKS_NARROW);

const PAPER = "#ecebe6";
const VIOLET_HI = "#b6abff";
// no < > & : ScrambleText writes innerHTML
const NOISE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_+*#=";
/** per-letter boot: noise for SCRAMBLE s (the first NOISE_FOR s of it), then the letter */
const SCRAMBLE = 0.34;
const NOISE_FOR = 0.2; // ScrambleText's revealDelay is in SECONDS and must stay < duration
/** noise glyphs are clipped to the letter's own box so they never smear across neighbours */
const CLIP_BOX = "inset(-40% 0% -40% 0%)";

/** Safety margin on the fit so sub-pixel rounding can never overflow. */
const FIT_PAD = 1.02;

/** the receded state: how far it goes, how much air opens between letters, what is left of the light */
const RECEDE = { desktop: 0.8, compact: 0.88 };
const TRACK_OPEN = 0.05; // em per letter: -0.045em of display tracking opens to just past neutral
const GHOST = 0.1;
/** the dot recedes too, but stays the most alive thing in the sentence (and never reads as a link's own status) */
const GHOST_DOT = 0.45;

/** a letter cell: shifted along the line by its index × the paragraph's --track */
const CELL =
  "inline-block [--k:var(--kn)] md:[--k:var(--kw)] [transform:translateX(calc(var(--k)*var(--track,0)*1em))] group-data-[receding]/line:will-change-transform";

const cellVars = (wi: number, ci: number) => ({ "--kn": K_NARROW[wi][ci], "--kw": K_WIDE[wi][ci] }) as CSSProperties;

export default function Finale() {
  const root = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  useGSAP(
    () => {
      const el = root.current;
      const p = textRef.current;
      if (!el || !p) return;
      const q = gsap.utils.selector(el) as (s: string) => HTMLElement[];
      const ending = el.closest<HTMLElement>("[data-next-ending]");

      /* 1. typesetting: kerned letter boxes + exact fit (all modes) */
      let cancelled = false;
      const typeset = () => {
        if (cancelled) return;
        const adv = measureAdvances(p, WORDS);
        if (!adv) return;
        q("[data-fword]").forEach((wordEl, wi) => {
          const widths = adv.words[wi];
          wordEl.querySelectorAll<HTMLElement>("[data-fc]").forEach((cell, ci) => {
            if (widths?.[ci]) cell.style.width = `${widths[ci].toFixed(4)}em`;
          });
        });
        p.style.setProperty("--fit-wide", (longestLine(adv, BREAKS_WIDE) * FIT_PAD).toFixed(4));
        p.style.setProperty("--fit-narrow", (longestLine(adv, BREAKS_NARROW) * FIT_PAD).toFixed(4));
      };
      if (document.fonts?.status === "loaded") typeset();
      else document.fonts?.ready.then(typeset);

      const mm = gsap.matchMedia();

      /* 2. the boot (one shot) */
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const chars = q("[data-fc]");
        const dot = q("[data-fdot]")[0];
        gsap.set(chars, { opacity: 0.07, fontWeight: 300 });
        if (dot) gsap.set(dot, { scale: 0, opacity: 0 });

        const tl = gsap.timeline({ paused: true });
        const STAGGER = 0.045;
        chars.forEach((c, i) => {
          const t = 0.02 + i * STAGGER;
          tl.set(c, { opacity: 1, color: VIOLET_HI, clipPath: CLIP_BOX, immediateRender: false }, t)
            .to(
              c,
              {
                duration: SCRAMBLE,
                ease: "none",
                scrambleText: { text: c.dataset.ch ?? "", chars: NOISE, revealDelay: NOISE_FOR, speed: 1.4 },
              },
              t,
            )
            .set(c, { clipPath: "none" }, t + SCRAMBLE)
            .to(c, { color: PAPER, fontWeight: 600, duration: 0.8, ease: "glide" }, t + SCRAMBLE);
        });
        const lit = 0.02 + chars.length * STAGGER + 0.3;
        if (dot) {
          tl.to(dot, { scale: 1, opacity: 1, duration: 0.9, ease: "glide" }, lit);
        }
        tl.call(() => stageBus.pulse(1), [], lit);

        ScrollTrigger.create({
          // Boot once the whole sentence is on screen: its centre at 62%. The
          // sentence sits in the middle of a sticky 100svh stage whose natural
          // top is the ending wrapper's top, and sticky boxes cannot be
          // measured reliably once they stick, so measure from the wrapper.
          ...(ending ? { trigger: ending, start: "top 12%" } : { trigger: p, start: "center 62%" }),
          once: true,
          onEnter: () => {
            tl.play();
          },
        });

        return () => {
          tl.kill();
          // a boot interrupted mid-scramble must never leave noise behind
          chars.forEach((c) => {
            if (c.dataset.ch) c.textContent = c.dataset.ch;
          });
        };
      });

      /* 3. the recede (scrubbed against what rises in front of it) */
      mm.add(
        {
          desktop: "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
          compact: "(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)",
        },
        (ctx) => {
          const { desktop } = ctx.conditions as { desktop: boolean };
          const scope = el.closest("section");
          const connect = scope?.querySelector<HTMLElement>("[data-next-connect]");
          const creditsTitle = scope?.querySelector<HTMLElement>("[data-next-credits] h3");
          if (!connect) return;

          gsap
            .timeline({
              defaults: { ease: "power2.out" },
              scrollTrigger: {
                trigger: connect,
                // from just before the block shows at the bottom of the frame
                // until its heading is up among the letters
                start: "top 97%",
                end: desktop ? "top 42%" : "top 60%",
                scrub: 0.8,
                // letters ride their own layers only while they are moving
                onToggle: (self) => p.toggleAttribute("data-receding", self.isActive),
              },
            })
            .fromTo(
              p,
              { scale: 1, "--track": 0 },
              { scale: desktop ? RECEDE.desktop : RECEDE.compact, "--track": TRACK_OPEN, duration: 1 },
              0,
            )
            .fromTo(q("[data-fglyphs]"), { opacity: 1 }, { opacity: GHOST, duration: 0.8 }, 0)
            .fromTo(q("[data-fdot-cell]"), { opacity: 1 }, { opacity: GHOST_DOT, duration: 0.8 }, 0);

          // Then the ghost (and its dot) dissolve. Desktop: it stays behind the
          // links, far away, until the credits' title comes up. Narrow screens:
          // the links run the full width and would sit on top of it (the lit dot
          // reads as one of their own), so it is gone before they reach it.
          const dissolve = desktop
            ? creditsTitle && { trigger: creditsTitle, start: "top 98%", end: "top 58%" }
            : { trigger: connect, start: "top 62%", end: "top 34%" };
          if (dissolve) {
            gsap.fromTo(
              el,
              { autoAlpha: 1 },
              { autoAlpha: 0, ease: "none", scrollTrigger: { ...dissolve, scrub: 0.6 } },
            );
          }

          return () => p.removeAttribute("data-receding");
        },
      );

      return () => {
        cancelled = true;
        mm.revert();
      };
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      data-next-finale=""
      // In flow by default (no JS, reduced motion); a sticky full-height stage
      // only where the script that makes it recede is running (html.js).
      className="gutter pointer-events-none relative py-[12vh] md:py-[13vh] motion-safe:[.js_&]:sticky motion-safe:[.js_&]:top-0 motion-safe:[.js_&]:flex motion-safe:[.js_&]:h-[100svh] motion-safe:[.js_&]:items-center motion-safe:[.js_&]:py-0"
    >
      <div className="frame @container relative">
        <p
          ref={textRef}
          data-finale-line=""
          className="group/line whitespace-nowrap font-semibold leading-[0.9] tracking-[-0.045em] text-paper [font-size:calc(100cqw/var(--fit-narrow,4.95))] md:[font-size:min(calc(100cqw/var(--fit-wide,5.85)),36svh)]"
        >
          <span className="sr-only">{next.finale}</span>
          <span aria-hidden="true">
            {WORDS.map((w, wi) => {
              const chars = Array.from(w);
              const lastWord = wi === WORDS.length - 1;
              const stopAt = lastWord && ENDS_WITH_STOP ? chars.length - 1 : -1;
              const letters = stopAt === -1 ? chars : chars.slice(0, stopAt);
              return (
                <Fragment key={wi}>
                  <span data-fword={wi} className="inline-block whitespace-nowrap">
                    {/* the letters dim as one group; the dot is kept out of it */}
                    <span data-fglyphs="" className="inline-block">
                      {letters.map((ch, ci) => (
                        <span key={ci} data-fc="" data-ch={ch} className={CELL} style={cellVars(wi, ci)}>
                          {ch}
                        </span>
                      ))}
                    </span>
                    {lastWord ? (
                      <span
                        data-fdot-cell=""
                        className={CELL}
                        style={
                          stopAt === -1
                            ? cellVars(wi, chars.length - 1) // no full stop in the copy: the dot follows the last letter
                            : cellVars(wi, stopAt)
                        }
                      >
                        <span
                          data-fdot=""
                          className="status-dot"
                          style={{ width: "0.13em", height: "0.13em", marginLeft: stopAt === -1 ? "0.08em" : "0.025em" }}
                        />
                      </span>
                    ) : null}
                  </span>
                  {wi < WORDS.length - 1 ? (
                    <>
                      {" "}
                      {BREAKS_WIDE.includes(wi) ? <br className="hidden md:inline" /> : null}
                      {BREAKS_NARROW.includes(wi) ? <br className="md:hidden" /> : null}
                    </>
                  ) : null}
                </Fragment>
              );
            })}
          </span>
        </p>
      </div>
    </div>
  );
}

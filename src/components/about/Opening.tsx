"use client";

/**
 * OPENING (#opening): the title sequence of /about and the page's only <h1>.
 *
 * Choreography (never a loading screen; the page is usable from frame one):
 *   0.0s  void (the particle film drifts behind)
 *   0.5s  line 1 resolves word by word out of a blur (light, fog)
 *   1.7s  line 2 resolves the same way; "understand how things worked"
 *         then swells in weight 300 → 560 (Host Grotesk keeps its advance
 *         widths across weights, so the swell never reflows the line)
 *   3.2s  "00 ── THE STORY OF A BUILDER." decodes in while its tracking
 *         closes from 0.6em to 0.18em
 *   4.0s  a minimal scroll hint: a 1px line that keeps descending
 * Any scroll intent (wheel, touch, keys, scroll) fast-forwards the intro.
 *
 * The film ignites with it: every particle unfolds from one point as the
 * first words resolve (StageEngine), inside a closed letterbox (stageBus.matte).
 *
 * Desktop (≥1024): the first 100vh is CSS-sticky and scrubbed. The camera
 * moves FORWARD, so the sentence does not recede: it comes toward the lens and
 * passes. Every word scales about the vanishing point at the centre of the
 * screen at its own rate (each sits at its own depth), so the sentence comes
 * apart in space as we go through it; line 1 is further back than line 2.
 * The letterbox opens, the tag's tracking opens up and fades. The second
 * 100vh is pure film while the stage morphs into Ch. 01.
 * After the intro the statement answers the pointer: words near it gain
 * weight (a quiet "lens"), again without any layout shift.
 *
 * After the sentence has passed, the film shows its title card: the dust
 * condenses into "The story of a builder." set in particles (StageEngine),
 * holds, and becomes the CRT of Chapter 01.
 *
 * Below 1024: same intro, no pin, a simple fade + drift as it scrolls away,
 * then 60svh of film for the title card.
 * Reduced motion: no intro, no scrub, no lens; final state, shorter section.
 */
import { Fragment, useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { opening } from "@/content/story";
import { scrollToTarget } from "@/components/system/SmoothScroll";
import { whenPageRevealed } from "./hud/pageReveal";
import { stageBus } from "./stage/stageBus";

const [LINE_1, LINE_2] = opening.lines;

/** The phrase that carries the statement (a selector over the copy, not new copy). */
const EMPHASIS = "understand how things worked";
const cut = LINE_2.indexOf(EMPHASIS);
const LEAD = cut > 0 ? LINE_2.slice(0, cut).trim() : LINE_2;
const STRESS = cut > 0 ? LINE_2.slice(cut).trim() : "";

const WEIGHT = { setup: 300, lead: 400, stress: 560 } as const;
/** Extra weight a word gains right under the pointer. */
const LENS_BOOST = 150;
/** Lens radius in CSS px. */
const LENS_RADIUS = 190;
const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const SCROLL_KEYS = new Set(["ArrowDown", "PageDown", "End", " ", "Spacebar"]);

/** A fixed pseudo-random depth per word, 0 (far) .. 1 (near). */
const depthOf = (i: number) => {
  const v = Math.sin((i + 1) * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};
const smooth01 = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function Words({ text, weight }: { text: string; weight: number }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, i) => (
        <Fragment key={`${i}-${word}`}>
          <span data-word="" data-weight={weight} className="inline-block" style={{ fontWeight: weight }}>
            {word}
          </span>
          {i < words.length - 1 ? " " : null}
        </Fragment>
      ))}
    </>
  );
}

export default function Opening() {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const line1 = useRef<HTMLSpanElement>(null);
  const line2 = useRef<HTMLSpanElement>(null);
  const tagRow = useRef<HTMLParagraphElement>(null);
  const tagIndex = useRef<HTMLSpanElement>(null);
  const tagRule = useRef<HTMLSpanElement>(null);
  const tagTrack = useRef<HTMLSpanElement>(null);
  const tagText = useRef<HTMLSpanElement>(null);
  const hintOuter = useRef<HTMLDivElement>(null);
  const hintButton = useRef<HTMLButtonElement>(null);
  const hintSeg = useRef<HTMLSpanElement>(null);

  useGSAP(
    (_ctx, contextSafe) => {
      const section = root.current;
      const h1 = title.current;
      const row = tagRow.current;
      const hintWrap = hintOuter.current;
      if (!section || !h1 || !row || !hintWrap || !contextSafe) return;

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const revealTargets = [h1, row, hintWrap];
      if (reduce) {
        revealTargets.forEach((el) => el.setAttribute("data-revealed", ""));
        return;
      }

      const words = gsap.utils.toArray<HTMLElement>("[data-word]", h1);
      const setupWords = gsap.utils.toArray<HTMLElement>("[data-word]", line1.current);
      const leadWords = gsap.utils.toArray<HTMLElement>("[data-lead] [data-word]", h1);
      const stressWords = gsap.utils.toArray<HTMLElement>("[data-stress] [data-word]", h1);

      // shared mutable flags (closures below read them; never React state)
      let introDone = false;
      let lensReady = false;
      let lensDirty = true;
      let hintVisible = true;
      let started = false;
      let rushAttached = false;
      let scrub: gsap.core.Timeline | null = null;
      let wakeLens: () => void = () => {};

      /* ------------------------------------------------------------------ */
      /* 1. Intro (time-based, plays once)                                   */
      /* ------------------------------------------------------------------ */
      gsap.set(words, { opacity: 0, filter: "blur(14px)", y: 18 });
      gsap.set(stressWords, { fontWeight: WEIGHT.setup });
      gsap.set([tagIndex.current, tagText.current], { opacity: 0 });
      gsap.set(tagRule.current, { scaleX: 0, transformOrigin: "left center" });
      gsap.set(hintButton.current, { autoAlpha: 0, y: 10 });
      revealTargets.forEach((el) => el.setAttribute("data-revealed", ""));

      const hintLoop = gsap
        .timeline({ paused: true, repeat: -1, repeatDelay: 0.8 })
        .fromTo(hintSeg.current, { scaleY: 0, transformOrigin: "50% 0%" }, { scaleY: 1, duration: 1.3, ease: "glide" })
        .set(hintSeg.current, { transformOrigin: "50% 100%" }, "+=0.2")
        .to(hintSeg.current, { scaleY: 0, duration: 1.0, ease: "swift" });

      const leadAt = 1.7;
      const stressAt = leadAt + leadWords.length * 0.07;
      const tagAt = 3.2;

      const detachRush = () => {
        if (!rushAttached) return;
        rushAttached = false;
        window.removeEventListener("wheel", rush);
        window.removeEventListener("touchmove", rush);
        window.removeEventListener("keydown", onKey);
        window.removeEventListener("scroll", onScroll);
      };

      const intro = gsap.timeline({
        paused: true,
        defaults: { ease: "glide" },
        onComplete: () => {
          introDone = true;
          detachRush();
          // hand the words back to CSS (the inline weights stay: they are the design)
          gsap.set(words, { clearProps: "filter,opacity" });
          // from here the scrub owns the tag's tracking (through its parent span)
          gsap.set(tagText.current, { clearProps: "letterSpacing" });
          lensReady = true;
          lensDirty = true;
        },
      });
      intro
        .to(setupWords, { opacity: 1, filter: "blur(0px)", y: 0, duration: 1.4, stagger: 0.07 }, 0.5)
        .to(leadWords, { opacity: 1, filter: "blur(0px)", y: 0, duration: 1.4, stagger: 0.07 }, leadAt)
        .to(stressWords, { opacity: 1, filter: "blur(0px)", y: 0, duration: 1.6, stagger: 0.08 }, stressAt)
        .to(
          stressWords,
          { fontWeight: WEIGHT.stress, duration: 2.2, stagger: 0.08, ease: "power2.inOut" },
          stressAt + 0.35,
        )
        .to(tagIndex.current, { opacity: 1, duration: 0.8, ease: "power1.out" }, tagAt)
        .to(tagRule.current, { scaleX: 1, duration: 1.4 }, tagAt + 0.05)
        .call(
          () => {
            if (tagText.current) tagText.current.textContent = "";
          },
          [],
          tagAt + 0.15,
        )
        .fromTo(
          tagText.current,
          { opacity: 0, letterSpacing: "0.6em" },
          { opacity: 1, letterSpacing: "0.18em", duration: 2.0 },
          tagAt + 0.15,
        )
        .to(
          tagText.current,
          {
            duration: 1.5,
            ease: "none",
            scrambleText: { text: opening.tag, chars: SCRAMBLE_CHARS, speed: 0.5, revealDelay: 0.25 },
          },
          tagAt + 0.15,
        )
        .to(hintButton.current, { autoAlpha: 1, y: 0, duration: 1.2 }, 4.0)
        .call(
          () => {
            if (hintVisible) hintLoop.play();
          },
          [],
          4.3,
        );

      /* start when the page is actually visible (after the power-cycle) */
      const start = contextSafe((afterTransition: boolean) => {
        if (started) return;
        started = true;
        // after a transition its own black already served as the "void"
        intro.play(afterTransition ? 0.3 : 0);
      });

      /* any intent to scroll fast-forwards the intro */
      const rush = contextSafe(() => {
        if (introDone) return;
        if (!started) start(false);
        gsap.to(intro, { timeScale: 8, duration: 0.35, ease: "power1.in", overwrite: true });
        detachRush();
      });
      const onKey = (e: KeyboardEvent) => {
        if (SCROLL_KEYS.has(e.key)) rush();
      };
      const onScroll = () => {
        if (window.scrollY > 4) rush();
      };
      rushAttached = true;
      window.addEventListener("wheel", rush, { passive: true });
      window.addEventListener("touchmove", rush, { passive: true });
      window.addEventListener("keydown", onKey);
      window.addEventListener("scroll", onScroll, { passive: true });

      const cancelReveal = whenPageRevealed(start);
      if (window.scrollY > 4) rush();
      // the film opens letterboxed on desktop (the bars open with the first
      // scroll, below). Smaller screens have no letterbox: leave the bus alone.
      if (window.matchMedia("(min-width: 1024px)").matches) stageBus.matte = window.scrollY < 8 ? 1 : 0;

      /* the hint loop only runs while the hint can be seen */
      ScrollTrigger.create({
        trigger: section,
        start: "top top",
        end: () => `top+=${Math.round(window.innerHeight * 0.12)} top`,
        invalidateOnRefresh: true,
        onLeave: () => {
          hintVisible = false;
          hintLoop.pause();
        },
        onEnterBack: () => {
          hintVisible = true;
          if (introDone) hintLoop.play();
        },
      });

      /* ------------------------------------------------------------------ */
      /* 2. Scroll: desktop recedes into depth, smaller screens fade + drift */
      /* ------------------------------------------------------------------ */
      const mm = gsap.matchMedia();
      mm.add(
        {
          desktop: "(min-width: 1024px)",
          small: "(max-width: 1023.98px)",
          lens: "(min-width: 1024px) and (hover: hover) and (pointer: fine)",
        },
        (context) => {
          const { desktop, lens } = (context.conditions ?? {}) as { desktop?: boolean; lens?: boolean };
          const l1 = line1.current;
          const l2 = line2.current;
          const st = stage.current;
          if (!l1 || !l2 || !st) return;

          if (desktop) {
            // Every word scales about the centre of the screen (the vanishing
            // point). Layout offsets, not rects: they ignore the live scale.
            const setOrigins = () => {
              const cx = st.clientWidth / 2;
              const cy = st.clientHeight / 2;
              for (const el of words) {
                let x = 0;
                let y = 0;
                let n: HTMLElement | null = el;
                while (n && n !== st) {
                  x += n.offsetLeft;
                  y += n.offsetTop;
                  n = n.offsetParent as HTMLElement | null;
                }
                if (n !== st) continue;
                gsap.set(el, { transformOrigin: `${cx - x}px ${cy - y}px` });
              }
              lensDirty = true;
            };
            setOrigins();

            const tl = gsap.timeline({
              defaults: { ease: "none" },
              scrollTrigger: {
                trigger: section,
                start: "top top",
                end: "bottom bottom",
                scrub: 0.8,
                onRefresh: setOrigins,
                onUpdate: () => wakeLens(),
                // past this scene the matte belongs to whoever is on screen
                onLeave: () => {
                  stageBus.matte = 0;
                },
              },
              onUpdate: () => {
                // The letterbox opens over the first third of the move. Only
                // while this scene is on screen: the scrub keeps easing for a
                // moment after a jump elsewhere and must not overrule the
                // scene the reader landed in.
                if (tl.scrollTrigger?.isActive) stageBus.matte = 1 - smooth01(0.03, 0.34, tl.progress());
              },
            });
            // Words of a line leave together and only then come apart: the
            // steep ease keeps the sentence set while it is still readable.
            // Line 1 is further back: it starts later and passes slower.
            setupWords.forEach((w, i) => {
              tl.fromTo(w, { scale: 1 }, { scale: 1.45 + 0.9 * depthOf(i), duration: 0.5, ease: "power3.in" }, 0.07);
            });
            [...leadWords, ...stressWords].forEach((w, i) => {
              tl.fromTo(w, { scale: 1 }, { scale: 1.9 + 1.5 * depthOf(i + 17), duration: 0.54, ease: "power3.in" }, 0.03);
            });
            tl.fromTo(l1, { opacity: 1, filter: "blur(0px)" }, { opacity: 0, filter: "blur(9px)", duration: 0.3, ease: "power1.in" }, 0.24)
              .fromTo(l2, { opacity: 1, filter: "blur(0px)" }, { opacity: 0, filter: "blur(12px)", duration: 0.32, ease: "power1.in" }, 0.22)
              .fromTo(tagTrack.current, { letterSpacing: "0.18em" }, { letterSpacing: "0.6em", duration: 0.5 }, 0)
              .fromTo(row, { opacity: 1, y: 0 }, { opacity: 0, y: -18, duration: 0.3 }, 0.02)
              .fromTo(hintWrap, { opacity: 1 }, { opacity: 0, duration: 0.08 }, 0)
              .to({}, { duration: 0.18 }, 0.82);
            scrub = tl;
          } else {
            scrub = gsap
              .timeline({
                defaults: { ease: "none" },
                scrollTrigger: {
                  trigger: section,
                  start: "top top",
                  end: () => `+=${Math.round(window.innerHeight * 0.62)}`,
                  invalidateOnRefresh: true,
                  scrub: 0.6,
                },
              })
              .fromTo([l1, l2], { y: 0, opacity: 1 }, { y: -64, opacity: 0, duration: 0.7, stagger: 0.1 }, 0)
              .fromTo(row, { opacity: 1 }, { opacity: 0, duration: 0.45 }, 0)
              .fromTo(hintWrap, { opacity: 1 }, { opacity: 0, duration: 0.15 }, 0);
          }

          if (!lens) {
            return () => {
              scrub = null;
            };
          }

          /* ---------------------------------------------------------------- */
          /* 3. The lens: words near the pointer gain weight (desktop, mouse)  */
          /* ---------------------------------------------------------------- */
          const base = words.map((w) => Number(w.dataset.weight) || WEIGHT.lead);
          const current = base.slice();
          // weights are written in steps of 10 (imperceptible): a word is only
          // re-shaped when its step changes, not on every frame of the lerp
          const written = base.slice();
          const centers = new Float32Array(words.length * 2);
          let px = -1e4;
          let py = -1e4;
          let inside = false;
          let ticking = false;

          const measure = () => {
            words.forEach((w, i) => {
              const r = w.getBoundingClientRect();
              centers[i * 2] = r.left + r.width / 2;
              centers[i * 2 + 1] = r.top + r.height / 2;
            });
            lensDirty = false;
          };

          const tick = () => {
            const on = lensReady && inside && (scrub ? scrub.progress() < 0.01 : true);
            if (on && lensDirty) measure();
            let moving = false;
            const r2 = LENS_RADIUS * LENS_RADIUS;
            for (let i = 0; i < words.length; i++) {
              let target = base[i];
              if (on) {
                const dx = centers[i * 2] - px;
                const dy = (centers[i * 2 + 1] - py) * 1.25;
                target += LENS_BOOST * Math.exp(-(dx * dx + dy * dy) / r2);
              }
              const delta = target - current[i];
              if (Math.abs(delta) < 0.5) current[i] = target;
              else {
                current[i] += delta * 0.12;
                moving = true;
              }
              const step = Math.round(current[i] / 10) * 10;
              if (step !== written[i]) {
                written[i] = step;
                words[i].style.fontWeight = String(step);
              }
            }
            if (!moving) {
              gsap.ticker.remove(tick);
              ticking = false;
            }
          };

          wakeLens = () => {
            if (ticking || !lensReady) return;
            ticking = true;
            gsap.ticker.add(tick);
          };

          const onMove = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return;
            px = e.clientX;
            py = e.clientY;
            inside = true;
            wakeLens();
          };
          const onOut = (e: PointerEvent) => {
            if (e.relatedTarget) return;
            inside = false;
            wakeLens();
          };
          const onResize = () => {
            lensDirty = true;
          };
          window.addEventListener("pointermove", onMove, { passive: true });
          document.addEventListener("pointerout", onOut, { passive: true });
          window.addEventListener("resize", onResize, { passive: true });

          return () => {
            window.removeEventListener("pointermove", onMove);
            document.removeEventListener("pointerout", onOut);
            window.removeEventListener("resize", onResize);
            gsap.ticker.remove(tick);
            ticking = false;
            wakeLens = () => {};
            words.forEach((w, i) => {
              w.style.fontWeight = String(base[i]);
              written[i] = base[i];
              current[i] = base[i];
            });
            scrub = null;
          };
        },
      );

      return () => {
        cancelReveal();
        detachRush();
      };
    },
    { scope: root },
  );

  const toChapterOne = () => {
    const section = root.current;
    if (!section) return;
    scrollToTarget(section.offsetTop + section.offsetHeight, { duration: 2.2 });
  };

  return (
    <section
      ref={root}
      id="opening"
      aria-labelledby="opening-title"
      // the stretch after the statement is the film's: the dust condenses into
      // the title card there (phones get 60svh of it, desktop a full viewport)
      className="relative h-[160svh] lg:h-[200vh] motion-reduce:h-[100svh]"
    >
      <div ref={stage} className="relative h-[100svh] overflow-clip lg:sticky lg:top-0">
        <div className="gutter flex h-full flex-col justify-end pb-[max(9.5rem,24svh)] lg:justify-center lg:pb-0">
          <div className="frame">
            <h1 ref={title} id="opening-title" data-reveal="" className="relative">
              <span className="sr-only">{`${LINE_1} ${LINE_2}`}</span>
              <span
                ref={line1}
                aria-hidden="true"
                data-line=""
                className="block text-title text-fog text-balance-safe will-change-transform"
              >
                <Words text={LINE_1} weight={WEIGHT.setup} />
              </span>
              <span
                ref={line2}
                aria-hidden="true"
                data-line=""
                className="mt-3 block text-display text-paper will-change-transform md:mt-5"
              >
                <span data-lead="" className="block">
                  <Words text={LEAD} weight={WEIGHT.lead} />
                </span>
                {STRESS ? (
                  <span data-stress="" className="block">
                    <Words text={STRESS} weight={WEIGHT.stress} />
                  </span>
                ) : null}
              </span>
            </h1>

            <p ref={tagRow} data-reveal="" className="mt-10 flex items-center gap-4 md:mt-14">
              <span ref={tagIndex} aria-hidden="true" className="mono-label tnum text-paper">
                00
              </span>
              <span ref={tagRule} aria-hidden="true" className="h-px w-10 bg-line-strong md:w-16" />
              <span ref={tagTrack} className="font-mono text-meta uppercase tracking-[0.18em] text-fog">
                <span className="sr-only">{opening.tag}</span>
                <span ref={tagText} aria-hidden="true" className="tracking-[inherit]">
                  {opening.tag}
                </span>
              </span>
            </p>
          </div>
        </div>

        <div
          ref={hintOuter}
          data-reveal=""
          className="absolute inset-x-0 bottom-7 flex justify-center lg:bottom-[calc(clamp(3rem,8.5vh,6rem)+1.5rem)]"
        >
          <button
            ref={hintButton}
            type="button"
            onClick={toChapterOne}
            className="flex flex-col items-center gap-3 px-4 pt-2 text-mute transition-colors duration-300 hover:text-paper"
          >
            <span className="mono-label">{opening.hint}</span>
            <span aria-hidden="true" className="relative block h-10 w-px overflow-hidden bg-line md:h-12">
              <span ref={hintSeg} className="absolute inset-0 block origin-top bg-paper/70" />
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

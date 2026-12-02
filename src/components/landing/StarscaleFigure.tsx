"use client";

/**
 * <StarscaleFigure> — FIG. 4: one landing page, three breakpoints.
 *
 *   VIEWPORT              390          768                      1440   ← buttons sit on
 *   ├─────────────────────┼────────────┼──────────────────────────┤      their ruler ticks
 *   ┌───────────────────────────────────────────────────────────┐
 *   │ header · 1440×72                                           │
 *   ├ hero · 1200×440 ──────────────────────────────────────────┤
 *   │ ▬▬▬▬▬▬                    ╳ image                          │
 *   ├ card 1 · 384×200 ┬ card 2 · 384×200 ┬ card 3 · 384×200 ───┤
 *   └───────────────────────────────────────────────────────────┘
 *                                                     1440 × 900
 *   12 cols · gutter 24 · margin 120                       ■ AUTO
 *
 * Scrolled to: a loose field of points snaps into the wireframe (stars →
 * scale). Then the page reflows 1440 → 768 → 390 → 768 → … every ~3s; the
 * frame's right edge rides the ruler and every label counts. Hover (tap) a
 * block to hold the loop and read its grid spec; the buttons jump to a
 * breakpoint (and stop the loop); AUTO resumes it. Keyboard focus inside the
 * figure also holds it. See ./work/starscaleSim for the engine.
 *
 * The controls fade in with the snap, but a control is never focused or
 * pressed while invisible: focus (Tab, click, assistive tech) or a press shows
 * them at once and skips whatever is left of the intro.
 *
 * Wide screens: the panel is at least 35rem and grows with the text column
 * beside it, so the caption always closes on the datasheet's last rule.
 *
 * Reduced motion: no stars, no loop; the buttons switch layouts instantly.
 */
import { useRef, type FocusEvent } from "react";
import Canvas2D, { type CanvasSize, type Frame } from "@/components/ui/Canvas2D";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { FigCaption, Ticks } from "./work/FigureFrame";
import { attachTouchTap, requestRepaint, whenFontsReady } from "./work/canvas";
import { createStarscaleSim, type StarscaleSim } from "./work/starscaleSim";
import { BPS } from "./work/wireframe";

const LABEL =
  "Wireframe of a landing page (header, hero, three feature cards, footer) reflowing between 1440, 768 and 390 pixel wide layouts.";

export default function StarscaleFigure({
  figure,
  className = "",
}: {
  figure: { title: string; caption: string };
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  /** show the controls: `now` at once (focus, press), else with the snap */
  const revealChrome = useRef<(now: boolean) => void>(() => {});
  const simRef = useRef<StarscaleSim | null>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const autoRef = useRef<HTMLButtonElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const getSim = () => {
    if (!simRef.current) simRef.current = createStarscaleSim();
    return simRef.current;
  };

  /** wide figures: each breakpoint button sits on its ruler tick */
  const placeControls = () => {
    const row = rowRef.current;
    if (!row) return;
    const lay = getSim().layout();
    row.dataset.mode = lay.mode;
    row.style.height = lay.mode === "ruler" ? `${Math.round(lay.rulerY - 2)}px` : "";
    btnRefs.current.forEach((b, i) => {
      if (b) b.style.left = lay.mode === "ruler" ? `${Math.round(lay.ticks[i] + 1)}px` : "";
    });
  };

  useGSAP(
    (_ctx, contextSafe) => {
      const el = wrapRef.current;
      if (!el || !contextSafe) return;
      const canvas = el.querySelector("canvas");
      // the instrument chrome arrives once the stars have snapped into place.
      // One-way: once shown (or shown at once) nothing re-hides or re-delays
      // it, whatever order focus and the scroll trigger arrive in.
      const chrome = [rowRef.current, footRef.current];
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let state: "hidden" | "fading" | "shown" = reduce ? "shown" : "hidden";
      if (!reduce) gsap.set(chrome, { opacity: 0 });
      revealChrome.current = contextSafe((now: boolean) => {
        if (state === "shown" || (state === "fading" && !now)) return;
        gsap.killTweensOf(chrome);
        if (now) {
          gsap.set(chrome, { opacity: 1 });
          state = "shown";
        } else {
          gsap.to(chrome, { opacity: 1, duration: 0.9, delay: 1.9, ease: "power2.out" });
          state = "fading";
        }
      });
      ScrollTrigger.create({
        trigger: el,
        start: "top 72%",
        once: true,
        onEnter: () => {
          getSim().start();
          revealChrome.current(false);
        },
      });
      const offFonts = whenFontsReady(() => {
        getSim().invalidate();
        requestRepaint(canvas);
      });
      const offTap = attachTouchTap(el, (x, y) => {
        getSim().tap(x, y);
        requestRepaint(canvas);
      });
      return () => {
        offFonts();
        offTap();
      };
    },
    { scope: wrapRef },
  );

  const setup = (s: CanvasSize) => {
    getSim().setup(s);
    placeControls();
  };
  const draw = (f: Frame) =>
    getSim().draw(f, {
      readout: readoutRef.current,
      buttons: btnRefs.current,
      bars: barRefs.current,
      auto: autoRef.current,
    });

  /** a control was focused or pressed: show the controls and the finished figure now */
  const engage = () => {
    revealChrome.current(true);
    if (getSim().skipIntro()) requestRepaint(wrapRef.current?.querySelector("canvas"));
  };
  const go = (i: number) => {
    engage();
    getSim().goTo(i);
    requestRepaint(wrapRef.current?.querySelector("canvas"));
  };
  const toggleAuto = () => {
    engage();
    getSim().toggleAuto();
    requestRepaint(wrapRef.current?.querySelector("canvas"));
  };
  // any focus (Tab, click, assistive tech) engages the figure; keyboard focus
  // also holds the loop (mouse focus does not)
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    engage();
    if (e.target instanceof HTMLElement && e.target.matches(":focus-visible")) getSim().setFocusHold(true);
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) getSim().setFocusHold(false);
  };

  return (
    <figure className={`lg:flex lg:flex-col ${className}`}>
      <div
        ref={wrapRef}
        onFocus={onFocus}
        onBlur={onBlur}
        className="relative h-[30rem] bg-panel sm:h-[32rem] md:h-[34rem] lg:h-auto lg:min-h-[35rem] lg:flex-1"
      >
        <Ticks />
        <Canvas2D className="absolute inset-0 h-full w-full" label={LABEL} setup={setup} draw={draw} />

        {/* breakpoints: on the ruler (wide) or a row (phones) */}
        <div
          ref={rowRef}
          role="group"
          aria-label="Viewport width"
          data-mode="ruler"
          className="group/bp absolute inset-x-0 top-0 flex items-center gap-1 px-4 pt-2 data-[mode=ruler]:items-end data-[mode=ruler]:pt-0 md:px-6"
        >
          <span aria-hidden="true" className="mono-label mr-2 text-dim group-data-[mode=ruler]/bp:pb-2">
            Viewport
          </span>
          {BPS.map((bp, i) => (
            <span key={bp.vw} className="contents">
              {i > 0 && (
                <span aria-hidden="true" className="mono-label text-dim group-data-[mode=ruler]/bp:hidden">
                  →
                </span>
              )}
              <button
                type="button"
                ref={(node) => {
                  btnRefs.current[i] = node;
                }}
                onClick={() => go(i)}
                aria-label={`Show the ${bp.vw} px layout`}
                data-cursor="link"
                className="mono-label relative flex h-11 items-center px-1.5 text-dim transition-[color] duration-300 hover:text-fog focus-visible:text-fog data-[active]:text-paper group-data-[mode=ruler]/bp:absolute group-data-[mode=ruler]/bp:bottom-0 group-data-[mode=ruler]/bp:h-9 group-data-[mode=ruler]/bp:-translate-x-full pointer-coarse:group-data-[mode=ruler]/bp:h-11 group-data-[mode=ruler]/bp:items-end group-data-[mode=ruler]/bp:pb-2"
              >
                <span className="tnum">{bp.vw}</span>
                <span
                  aria-hidden="true"
                  ref={(node) => {
                    barRefs.current[i] = node;
                  }}
                  className="absolute inset-x-1.5 bottom-2 h-px origin-left scale-x-0 bg-violet group-data-[mode=ruler]/bp:bottom-1"
                />
              </button>
            </span>
          ))}
        </div>

        {/* readout + loop toggle */}
        <div
          ref={footRef}
          className="absolute inset-x-4 bottom-2 flex items-center justify-between gap-4 md:inset-x-6 md:bottom-2.5"
        >
          <p aria-hidden="true" className="min-w-0 font-mono text-meta tracking-[0.01em] text-fog">
            <span ref={readoutRef} className="tnum">
              {BPS[0].cols} cols · gutter {BPS[0].gutter} · margin {BPS[0].margin}
            </span>
          </p>
          <button
            ref={autoRef}
            type="button"
            onClick={toggleAuto}
            aria-label="Cycle through the layouts automatically"
            aria-pressed="true"
            data-on=""
            data-cursor="link"
            className="group/auto mono-label flex h-11 shrink-0 items-center gap-2 text-dim transition-[color] duration-300 hover:text-fog focus-visible:text-fog data-[on]:text-mute motion-reduce:hidden"
          >
            <span
              aria-hidden="true"
              className="size-1.5 border border-mute transition-colors duration-300 group-data-[on]/auto:border-violet group-data-[on]/auto:bg-violet"
            />
            Auto
          </button>
        </div>
      </div>

      <FigCaption
        title={figure.title}
        caption={figure.caption}
        hint="Hover a block for its grid spec."
        touchHint="Tap a block for its grid spec."
      />
    </figure>
  );
}

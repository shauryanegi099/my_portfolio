"use client";

/**
 * <LazybullFigure> — FIG. 3: Monte Carlo price paths under geometric Brownian
 * motion, simulated live from a seeded PRNG (see ./work/gbm, ./work/lazybullSim).
 *
 *   ┌ dS = μS dt + σS dW ─────────────────────────── 512 PATHS · 56 DRAWN ┐
 *   │  S₀ = 100 · μ = 0.05 · σ = 0.25 · T = 1                             │
 *   │  S                                                        n 512      │
 *   │ 200 ┤                         ....''''                   │▆          │
 *   │ 100 ┼ - - - =========::::::::::                           │▆▆▆▆▆      │
 *   │  50 ┤                         ''''....                   │▆▆         │
 *   │     0      0.25      0.50      0.75       T                         │
 *   │  t 1.00   mean 104.1   p5 67.2   p95 151.8                SYNTHETIC  │
 *   └──────────────────────────────────────────────────────────────────────┘
 *   FIG. 3 · caption (synthetic, illustrative) · interaction hint
 *
 * Scrolled to: the first simulation sweeps 0 → T (~2.8s) while the marginal
 * histogram diffuses; then stillness, broken every ~4s by a few paths being
 * re-simulated. Hover (drag on touch) moves a time cursor; a click (Enter)
 * runs the whole simulation again from the next seed: every path changes, the
 * band barely moves. The frame is a keyboard slider (←/→ Δt 0.05, Home/End).
 * Readouts are DOM writes from the draw loop; no React state per frame.
 * Reduced motion: the final ensemble, drawn once; the cursor still answers.
 */
import { useId, useRef, type FocusEvent, type KeyboardEvent } from "react";
import Canvas2D, { type CanvasSize, type Frame, type Pointer } from "@/components/ui/Canvas2D";
import { Equation } from "@/components/ui/Equation";
import { ScrollTrigger, useGSAP } from "@/lib/gsap";
import { FigCaption, Ticks } from "./work/FigureFrame";
import { GBM } from "./work/gbm";
import { requestRepaint, whenFontsReady } from "./work/canvas";
import { createLazybullSim, type LazybullSim } from "./work/lazybullSim";

const LABEL = `Monte Carlo simulation: ${GBM.paths} synthetic price paths under geometric Brownian motion, ${GBM.shown} of them drawn, with the mean path and the 5th to 95th percentile band widening over time. Illustrative only.`;

const KEYS: Record<string, "left" | "right" | "home" | "end" | "clear"> = {
  ArrowLeft: "left",
  ArrowDown: "left",
  ArrowRight: "right",
  ArrowUp: "right",
  Home: "home",
  End: "end",
  Escape: "clear",
};

export default function LazybullFigure({
  figure,
  className = "",
}: {
  figure: { title: string; caption: string };
  className?: string;
}) {
  const capId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<LazybullSim | null>(null);
  const tRef = useRef<HTMLElement>(null);
  const meanRef = useRef<HTMLElement>(null);
  const p5Ref = useRef<HTMLElement>(null);
  const p95Ref = useRef<HTMLElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);

  const getSim = () => {
    if (!simRef.current) simRef.current = createLazybullSim();
    return simRef.current;
  };

  useGSAP(
    () => {
      const el = wrapRef.current;
      if (!el) return;
      // the first simulation runs when the figure is properly on screen
      ScrollTrigger.create({ trigger: el, start: "top 78%", once: true, onEnter: () => getSim().start() });
      // canvas text is rasterised at draw time: redraw ticks once Geist Mono lands
      const off = whenFontsReady(() => {
        getSim().invalidateStatic();
        requestRepaint(el.querySelector("canvas"));
      });
      // touch: a drag across reads the figure; a scroll that starts on it must not
      const onCancel = (e: PointerEvent) => {
        if (e.pointerType === "touch") getSim().releaseTouch();
      };
      el.addEventListener("pointercancel", onCancel, { passive: true });
      return () => {
        off();
        el.removeEventListener("pointercancel", onCancel);
      };
    },
    { scope: wrapRef },
  );

  const setup = (s: CanvasSize) => getSim().setup(s);
  const draw = (f: Frame) =>
    getSim().draw(f, {
      t: tRef.current,
      mean: meanRef.current,
      p5: p5Ref.current,
      p95: p95Ref.current,
      status: statusRef.current,
    });

  const rerun = (el: HTMLElement | null) => {
    getSim().rerun();
    requestRepaint(el?.querySelector("canvas"));
  };
  // mouse / pen: a click re-runs the simulation (touch: a tap only places the cursor)
  const onPointerDown = (p: Pointer) => {
    if (p.type !== "touch") rerun(wrapRef.current);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      rerun(e.currentTarget);
      return;
    }
    const action = KEYS[e.key];
    if (!action) return;
    e.preventDefault();
    const text = getSim().key(action);
    const el = e.currentTarget;
    if (text) {
      el.setAttribute("aria-valuetext", text);
      el.setAttribute("aria-valuenow", text.slice(2, 6));
    }
    requestRepaint(el.querySelector("canvas"));
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    getSim().key("clear");
    requestRepaint(e.currentTarget.querySelector("canvas"));
  };

  return (
    <figure className={className}>
      <div
        ref={wrapRef}
        role="slider"
        tabIndex={0}
        aria-label={`${figure.title}: time cursor. Enter runs the simulation again.`}
        aria-describedby={capId}
        aria-valuemin={0}
        aria-valuemax={GBM.T}
        // initial value; the key handler updates both on the DOM (no React state)
        aria-valuenow={GBM.T}
        aria-valuetext="t 1.00, the terminal distribution"
        aria-orientation="horizontal"
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className="relative h-[27rem] bg-panel sm:h-[30rem] md:h-[34rem] lg:h-[36rem]"
      >
        <Ticks />
        <Canvas2D
          className="absolute inset-0 h-full w-full"
          label={LABEL}
          setup={setup}
          draw={draw}
          onPointerDown={onPointerDown}
        />

        {/* the model, top-left */}
        <div className="pointer-events-none absolute left-4 top-4 md:left-5 md:top-5">
          <Equation name="gbm" className="block text-[0.8125rem] leading-none text-paper md:text-[0.9375rem]" />
          <p aria-hidden="true" className="mt-2.5 font-mono text-meta tracking-[0.01em] text-dim">
            S<span className="relative top-[0.3em] text-[0.8em]">0</span> = {GBM.S0} · μ = {GBM.mu} · σ = {GBM.sigma} ·
            T = {GBM.T}
          </p>
        </div>

        {/* simulation status, top-right */}
        <p
          aria-hidden="true"
          className="mono-label pointer-events-none absolute right-4 top-4 text-mute md:right-5 md:top-5"
        >
          <span ref={statusRef} className="tnum">
            {GBM.paths} paths · queued
          </span>
        </p>

        {/* live readout of the cross-section under the cursor (t = T at rest) */}
        <dl
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 bottom-3.5 flex flex-wrap items-baseline gap-x-5 gap-y-1 font-mono text-meta tracking-[0.01em] md:inset-x-5 md:bottom-4"
        >
          <div className="flex gap-1.5">
            <dt className="text-dim">t</dt>
            <dd ref={tRef} className="tnum text-paper">
              —
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-dim">mean</dt>
            <dd ref={meanRef} className="tnum text-paper">
              —
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-dim">p5</dt>
            <dd ref={p5Ref} className="tnum text-violet-hi">
              —
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-dim">p95</dt>
            <dd ref={p95Ref} className="tnum text-violet-hi">
              —
            </dd>
          </div>
          <div className="mono-label ml-auto text-mute">synthetic</div>
        </dl>
      </div>

      <FigCaption
        id={capId}
        title={figure.title}
        caption={figure.caption}
        hint="Hover to read a cross-section; click to run it again."
        touchHint="Drag across it to read a cross-section."
      />
    </figure>
  );
}

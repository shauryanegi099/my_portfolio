"use client";

/**
 * Plate 02.2 · Mathematics
 *
 * A wireframe surface z = f(x, y) with hand-rolled perspective and hidden-line
 * removal (lib/surface.ts). Every ~4 s a reshaping front sweeps the grid from
 * one function to the next (sin x cos y -> saddle -> Gaussian -> sin r / r);
 * the legend crossfades the typeset equation. Drag (mouse) rotates with
 * inertia, a click changes the function from the point you clicked, hover
 * probes the nearest vertex (true x, y, z + a dropped line to the floor),
 * tap pins the probe on touch screens. The selector buttons are the keyboard
 * path to every function.
 *
 * Reduced motion: no idle rotation, no morph, no inertia. The surface is drawn
 * once and only redraws on direct interaction (drag, probe, selector).
 */
import { useEffect, useRef, useState } from "react";
import Canvas2D from "@/components/ui/Canvas2D";
import { Equation } from "@/components/ui/Equation";
import type { PlateProps } from "../types";
import { SURFACES, SurfaceSim } from "./lib/surface";

const DRAG_THRESHOLD = 4;

export default function MathematicsPlate({ active }: PlateProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<SurfaceSim | null>(null);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const probeRef = useRef<HTMLParagraphElement>(null);
  const probeXRef = useRef<HTMLSpanElement>(null);
  const probeYRef = useRef<HTMLSpanElement>(null);
  const probeZRef = useRef<HTMLSpanElement>(null);
  const camRef = useRef<HTMLParagraphElement>(null);
  const yawRef = useRef<HTMLSpanElement>(null);
  const pitchRef = useRef<HTMLSpanElement>(null);
  const [fn, setFn] = useState({ cur: 0, prev: -1 });

  const getSim = () => (simRef.current ??= new SurfaceSim());

  // wire the engine to its DOM readouts and the legend
  useEffect(() => {
    const sim = getSim();
    sim.onFn = (i) => setFn((st) => (st.cur === i ? st : { cur: i, prev: st.cur }));
    sim.dom = {
      bars: barRefs.current,
      probe: probeRef.current,
      probeX: probeXRef.current,
      probeY: probeYRef.current,
      probeZ: probeZRef.current,
      cam: camRef.current,
      yaw: yawRef.current,
      pitch: pitchRef.current,
    };
    return () => sim.dispose();
  }, []);

  // focus: the first activation raises the landscape; an inactive plate only
  // answers the pointer (its loop is paused by Canvas2D)
  useEffect(() => {
    getSim().setActive(active);
  }, [active]);

  // mouse: drag to rotate, click to change the function; touch: tap to probe
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    type Drag = { x: number; y: number; t: number; moved: number };
    let drag: Drag | null = null;
    let tap: { x: number; y: number; t: number } | null = null;

    const onCanvas = (t: EventTarget | null) => t instanceof HTMLCanvasElement && root.contains(t);
    const local = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const noSelect = (e: Event) => e.preventDefault();

    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      const dt = Math.max(0.001, (e.timeStamp - drag.t) / 1000);
      const before = drag.moved;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.t = e.timeStamp;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > DRAG_THRESHOLD) {
        if (before <= DRAG_THRESHOLD) getSim().beginDrag();
        getSim().dragBy(dx, dy, dt);
      }
    };
    const stopDrag = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("selectstart", noSelect);
    };
    const onUp = (e: PointerEvent) => {
      if (!drag) return;
      const dragged = drag.moved > DRAG_THRESHOLD;
      drag = null;
      stopDrag();
      if (dragged) getSim().endDrag();
      else if (e.type === "pointerup" && onCanvas(e.target)) {
        const [x, y] = local(e);
        getSim().clickAt(x, y);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!onCanvas(e.target)) return;
      if (e.pointerType === "mouse") {
        if (e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: 0 };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
        window.addEventListener("selectstart", noSelect);
      } else {
        tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      }
    };
    const onTapUp = (e: PointerEvent) => {
      if (!tap || e.pointerType === "mouse") return;
      const ok = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10 && e.timeStamp - tap.t < 600;
      tap = null;
      if (ok) {
        const [x, y] = local(e);
        getSim().tapAt(x, y);
      }
    };
    const onTapCancel = () => {
      tap = null;
    };

    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointerup", onTapUp);
    root.addEventListener("pointercancel", onTapCancel);
    return () => {
      stopDrag();
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerup", onTapUp);
      root.removeEventListener("pointercancel", onTapCancel);
    };
  }, []);

  return (
    <div ref={rootRef} className="@container absolute inset-0 select-none">
      <Canvas2D
        className="absolute inset-0 h-full w-full"
        paused={!active}
        label="Wireframe plot of a surface z = f(x, y), changing between four functions. Drag to rotate."
        cursor="crosshair"
        touchAction="manipulation"
        setup={(s) => getSim().setup(s)}
        draw={(f) => getSim().draw(f)}
      />

      {/* legend: the function currently drawn, typeset */}
      <div className="pointer-events-none absolute left-4 top-4 @lg:left-6 @lg:top-6">
        <div className="grid text-[1.0625rem] leading-none text-paper @lg:text-[1.3rem]">
          {SURFACES.map((s, i) => {
            const state = i === fn.cur ? "on" : i === fn.prev ? "out" : "off";
            return (
              <div
                key={s.key}
                aria-hidden={i !== fn.cur}
                data-state={state}
                className="col-start-1 row-start-1 transition-[opacity,translate,filter] duration-700 ease-glide data-[state=off]:translate-y-2 data-[state=off]:opacity-0 data-[state=off]:blur-[3px] data-[state=out]:-translate-y-2 data-[state=out]:opacity-0 data-[state=out]:blur-[3px]"
              >
                <Equation name={s.key} className="block whitespace-nowrap" />
                <span className="mono-text mt-2.5 block text-mute tnum">{s.domainText}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* selector: four functions, the active one counts down to the next morph */}
      <div
        role="group"
        aria-label="Surface function"
        className="absolute right-2 top-2 flex @lg:right-4 @lg:top-4"
      >
        {SURFACES.map((s, i) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={fn.cur === i}
            aria-label={`Show ${s.text}`}
            onClick={() => getSim().select(i)}
            className="group relative grid h-9 w-9 place-items-center text-mute transition-colors duration-300 hover:text-paper aria-pressed:text-paper pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <span className="mono-text tnum">{String(i + 1).padStart(2, "0")}</span>
            <span
              aria-hidden="true"
              className="absolute inset-x-2 bottom-1.5 h-px bg-line-strong opacity-0 transition-opacity duration-300 group-aria-pressed:opacity-100"
            >
              <span
                ref={(el) => {
                  barRefs.current[i] = el;
                }}
                className="absolute inset-0 origin-left bg-violet [transform:scaleX(0)]"
              />
            </span>
          </button>
        ))}
      </div>

      {/* live readout: probe (true values of the named function) or camera */}
      <div
        aria-hidden="true"
        className="mono-text pointer-events-none absolute bottom-3 left-4 grid whitespace-pre tnum @lg:bottom-5 @lg:left-6"
      >
        <p ref={probeRef} className="col-start-1 row-start-1 opacity-0 transition-opacity duration-300">
          <span className="text-dim">{"x "}</span>
          <span ref={probeXRef} className="text-fog" />
          <span className="text-dim">{"   y "}</span>
          <span ref={probeYRef} className="text-fog" />
          <span className="text-dim">{"   z "}</span>
          <span ref={probeZRef} className="text-violet-hi" />
        </p>
        <p ref={camRef} className="col-start-1 row-start-1 text-dim transition-opacity duration-300">
          {"yaw "}
          <span ref={yawRef} className="text-mute" />
          {"   pitch "}
          <span ref={pitchRef} className="text-mute" />
        </p>
      </div>
    </div>
  );
}

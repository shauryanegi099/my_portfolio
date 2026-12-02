"use client";

/**
 * <Canvas2D> — the shared primitive for every 2D visualization on the site.
 *
 * It owns the boring, easy-to-get-wrong parts so a visualization only writes
 * its simulation + drawing:
 *   - DPR-correct sizing via ResizeObserver (capped, default 2)
 *   - one clock: frames come from gsap.ticker (shared with Lenis/ScrollTrigger)
 *   - pauses when offscreen (IntersectionObserver) or when `paused` is true
 *   - pointer tracking in local CSS px + normalized coords, clicks, velocity
 *   - reduced motion: no loop; draws once, then redraws only on interaction
 *   - accessible: decorative (aria-hidden) unless `label` is given
 *
 *   <Canvas2D
 *     className="absolute inset-0"
 *     label="Breadth-first search wavefront"
 *     setup={({ w, h }) => { sim.reset(w, h) }}
 *     draw={({ ctx, w, h, t, dt, pointer }) => { ... }}
 *   />
 *
 * `draw` and `setup` are read from refs, so passing new closures each render
 * does NOT restart the loop. Keep simulation state in refs / closures, never
 * in React state.
 */
import { useEffect, useRef, type CSSProperties } from "react";
import { gsap } from "@/lib/gsap";
import { useIsomorphicLayoutEffect } from "@/lib/hooks";

export type Pointer = {
  /** CSS px, relative to the canvas top-left */
  x: number;
  y: number;
  /** normalized: -1..1 across the canvas (y grows downward) */
  nx: number;
  ny: number;
  /** pointer currently over the canvas */
  inside: boolean;
  /** primary button / touch is down */
  down: boolean;
  /** increments on every pointerdown inside the canvas */
  clicks: number;
  /** smoothed velocity, CSS px per second */
  vx: number;
  vy: number;
  /** pointer type of the last event */
  type: string;
};

export type CanvasSize = { w: number; h: number; dpr: number; ctx: CanvasRenderingContext2D };

export type Frame = CanvasSize & {
  /** seconds this canvas has been running (pauses excluded) */
  t: number;
  /** frame delta in seconds, clamped to 1/20 */
  dt: number;
  frame: number;
  pointer: Pointer;
  reduced: boolean;
};

type Props = {
  draw: (f: Frame) => void;
  /** Called on mount and after every resize (canvas is already sized). */
  setup?: (s: CanvasSize & { pointer: Pointer; reduced: boolean }) => void;
  className?: string;
  style?: CSSProperties;
  dprCap?: number;
  /** Accessible description. Omit for purely decorative canvases. */
  label?: string;
  /** External pause (e.g. a plate that is not the active one). */
  paused?: boolean;
  /** Keep running even when offscreen (rarely needed). */
  alwaysRun?: boolean;
  /** Custom cursor mode while hovering (see system/Cursor). Default: "crosshair". */
  cursor?: "crosshair" | "hide" | "drag" | "link" | "default";
  cursorLabel?: string;
  /** Called on pointerdown inside the canvas (after pointer state updates). */
  onPointerDown?: (p: Pointer) => void;
  /** CSS touch-action. Default "pan-y" so vertical page scrolling still works. */
  touchAction?: CSSProperties["touchAction"];
};

export default function Canvas2D({
  draw,
  setup,
  className,
  style,
  dprCap = 2,
  label,
  paused = false,
  alwaysRun = false,
  cursor = "crosshair",
  cursorLabel,
  onPointerDown,
  touchAction = "pan-y",
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  const setupRef = useRef(setup);
  const downRef = useRef(onPointerDown);
  const pausedRef = useRef(paused);
  // keep the latest callbacks without restarting the loop
  useIsomorphicLayoutEffect(() => {
    drawRef.current = draw;
    setupRef.current = setup;
    downRef.current = onPointerDown;
  });

  // expose pause changes to the running loop without re-running the effect
  const syncRef = useRef<() => void>(() => {});
  useEffect(() => {
    pausedRef.current = paused;
    syncRef.current();
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size: CanvasSize = { w: 1, h: 1, dpr: 1, ctx };
    const pointer: Pointer = {
      x: -9999,
      y: -9999,
      nx: 0,
      ny: 0,
      inside: false,
      down: false,
      clicks: 0,
      vx: 0,
      vy: 0,
      type: "mouse",
    };

    let t = 0;
    let frame = 0;
    let inView = alwaysRun;
    let running = false;
    let lastMoveT = 0;
    let pendingStatic = 0;

    const frameObj = (dt: number): Frame => ({
      ...size,
      t,
      dt,
      frame,
      pointer,
      reduced,
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      // A transformed ancestor (a plate turning in 3D, a scaling scene)
      // distorts the rect. The layout box is the truth then; otherwise keep
      // the rect's sub-pixel precision.
      const lw = canvas.offsetWidth;
      const lh = canvas.offsetHeight;
      const w = Math.max(1, lw > 0 && Math.abs(lw - rect.width) > 1 ? lw : rect.width);
      const h = Math.max(1, lh > 0 && Math.abs(lh - rect.height) > 1 ? lh : rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      size.w = w;
      size.h = h;
      size.dpr = dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      setupRef.current?.({ ...size, pointer, reduced });
      if (!running) drawStatic();
    };

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(deltaMs / 1000, 1 / 20);
      t += dt;
      frame++;
      // decay velocity when the pointer stops
      if (t - lastMoveT > 0.05) {
        pointer.vx *= 0.85;
        pointer.vy *= 0.85;
      }
      drawRef.current(frameObj(dt));
    };

    const drawStatic = () => {
      if (pendingStatic) return;
      pendingStatic = requestAnimationFrame(() => {
        pendingStatic = 0;
        drawRef.current(frameObj(1 / 60));
      });
    };

    const sync = () => {
      const shouldRun = !reduced && inView && !pausedRef.current;
      if (shouldRun && !running) {
        gsap.ticker.add(tick);
        running = true;
      } else if (!shouldRun && running) {
        gsap.ticker.remove(tick);
        running = false;
      }
    };
    syncRef.current = sync;

    const updatePointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const now = t;
      const dtm = Math.max(1 / 240, now - lastMoveT);
      if (pointer.inside) {
        pointer.vx = pointer.vx * 0.6 + ((x - pointer.x) / dtm) * 0.4;
        pointer.vy = pointer.vy * 0.6 + ((y - pointer.y) / dtm) * 0.4;
      }
      lastMoveT = now;
      pointer.x = x;
      pointer.y = y;
      pointer.nx = (x / size.w) * 2 - 1;
      pointer.ny = (y / size.h) * 2 - 1;
      pointer.type = e.pointerType;
    };

    const onMove = (e: PointerEvent) => {
      updatePointer(e);
      pointer.inside = true;
      if (!running) drawStatic();
    };
    const onDown = (e: PointerEvent) => {
      updatePointer(e);
      pointer.inside = true;
      pointer.down = true;
      pointer.clicks++;
      downRef.current?.(pointer);
      if (!running) drawStatic();
    };
    const onUp = () => {
      pointer.down = false;
      if (!running) drawStatic();
    };
    const onLeave = () => {
      pointer.inside = false;
      pointer.down = false;
      if (!running) drawStatic();
    };

    canvas.addEventListener("pointermove", onMove, { passive: true });
    canvas.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    canvas.addEventListener("pointerleave", onLeave, { passive: true });
    canvas.addEventListener("pointercancel", onLeave, { passive: true });

    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);

    let io: IntersectionObserver | null = null;
    if (!alwaysRun) {
      io = new IntersectionObserver(
        (entries) => {
          inView = entries.some((en) => en.isIntersecting);
          sync();
        },
        { rootMargin: "15% 0px 15% 0px" },
      );
      io.observe(canvas);
    }

    resize();
    sync();

    return () => {
      if (running) gsap.ticker.remove(tick);
      running = false;
      syncRef.current = () => {};
      if (pendingStatic) cancelAnimationFrame(pendingStatic);
      ro.disconnect();
      io?.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("pointercancel", onLeave);
    };
  }, [dprCap, alwaysRun]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ touchAction, ...style }}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      data-cursor={cursor === "default" ? undefined : cursor}
      data-cursor-label={cursorLabel}
    />
  );
}

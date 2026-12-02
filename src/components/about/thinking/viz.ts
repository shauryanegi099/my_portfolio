/**
 * Shared helpers for the Chapter 02 plate visualizations (Canvas2D).
 * Pure functions + tiny factories; no React. Colours mirror the tokens in
 * src/app/globals.css so canvas drawings match the type around them.
 */
import type { PointerEvent as ReactPointerEvent } from "react";

/** rgb triplets of the design tokens, for rgba() strings */
export const RGB = {
  paper: "236,235,230",
  fog: "180,179,174",
  mute: "144,143,150",
  dim: "124,123,131",
  violet: "139,123,255",
  violetHi: "182,171,255",
  violetLo: "42,36,82",
} as const;

export function rgba(rgb: string, a: number): string {
  const v = a < 0 ? 0 : a > 1 ? 1 : Math.round(a * 1000) / 1000;
  return `rgba(${rgb},${v})`;
}

/** Deterministic PRNG (mulberry32). Same seed, same sequence. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Frame-rate independent smoothing factor for `v += (target - v) * damp(dt, rate)` */
export const damp = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

let monoStack = "";
/** Canvas font string in Geist Mono (resolved from the next/font CSS variable). */
export function monoFont(px: number, weight = 400): string {
  if (!monoStack && typeof window !== "undefined") {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono").trim();
    monoStack = `${v ? `${v}, ` : ""}ui-monospace, SFMono-Regular, Menlo, monospace`;
  }
  return `${weight} ${px}px ${monoStack || "monospace"}`;
}

export const formatInt = (n: number) => Math.round(n).toLocaleString("en-US");

/** Unicode minus for signed readouts (−0.0213, not -0.0213). */
export const signed = (v: number, digits: number) =>
  `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`;

/**
 * Touch tap detection for a canvas wrapper. The canvases keep
 * `touch-action: pan-x pan-y` so a swipe still scrolls the page / the mobile
 * carousel; a tap is a touch that ends close to where it started, quickly,
 * without being cancelled by the browser's pan.
 * Mouse / pen clicks are handled by <Canvas2D onPointerDown>.
 */
export function createTouchTap(onTap: (x: number, y: number) => void) {
  let id = -1;
  let sx = 0;
  let sy = 0;
  let st = 0;
  return {
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      // only touches that start on the canvas itself (not on controls above it)
      if (e.pointerType !== "touch" || !(e.target instanceof HTMLCanvasElement)) return;
      id = e.pointerId;
      sx = e.clientX;
      sy = e.clientY;
      st = performance.now();
    },
    onPointerUp(e: ReactPointerEvent<HTMLElement>) {
      if (e.pointerId !== id) return;
      id = -1;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12 || performance.now() - st > 600) return;
      const r = e.currentTarget.getBoundingClientRect();
      onTap(e.clientX - r.left, e.clientY - r.top);
    },
    onPointerCancel() {
      id = -1;
    },
  };
}

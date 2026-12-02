/**
 * Canvas palette for the Chapter 02 plates. Same hexes as the design tokens
 * in globals.css, as RGB triples so drawings can mix and fade them.
 */
export type RGB = readonly [number, number, number];

export const PAPER: RGB = [236, 235, 230]; // #ecebe6
export const FOG: RGB = [180, 179, 174]; // #b4b3ae
export const MUTE: RGB = [144, 143, 150]; // #908f96
export const DIM: RGB = [124, 123, 131]; // #7c7b83
export const VIOLET: RGB = [139, 123, 255]; // #8b7bff
export const VIOLET_HI: RGB = [182, 171, 255]; // #b6abff
export const VOID: RGB = [5, 5, 6]; // #050506

export function rgba(c: RGB, a: number): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${Math.round(Math.max(0, Math.min(1, a)) * 1000) / 1000})`;
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** The site's mono face as a canvas font string (next/font injects the family). */
export function monoFont(px: number): string {
  let family = "";
  if (typeof document !== "undefined") {
    family = getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono").trim();
  }
  return `${px}px ${family || "ui-monospace"}, ui-monospace, "SF Mono", Menlo, monospace`;
}

/** Tiny math helpers shared by the plates. */
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent damping factor for `x += (target - x) * k`. */
export const damp = (lambda: number, dt: number) => 1 - Math.exp(-lambda * dt);

/**
 * Proper minus sign + fixed decimals. Positive values get a leading space so
 * columns stay aligned in a monospace face (render with white-space: pre).
 */
export function fmt(v: number, digits = 2): string {
  const s = Math.abs(v).toFixed(digits);
  const zero = Number(s) === 0;
  return (v < 0 && !zero ? "−" : " ") + s;
}

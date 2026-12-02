/**
 * Small shared helpers for the Work figures (FIG. 3, FIG. 4): the design
 * tokens as canvas colours, the mono face for canvas text, and a touch-tap
 * detector that never fires for a scroll that happens to start on a figure.
 */

/* rgb triplets of the design tokens (src/app/globals.css) */
export const PAPER = "236,235,230";
export const VIOLET = "139,123,255";
export const VIOLET_HI = "182,171,255";
export const VIOLET_LO = "42,36,82";
export const PANEL = "#101013";

export const rgba = (rgb: string, a: number) => `rgba(${rgb},${a.toFixed(3)})`;

let monoStack = "";

/** Canvas font string in Geist Mono (the next/font variable on <html>). */
export function monoFont(px: number, weight = 400): string {
  if (!monoStack && typeof window !== "undefined") {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono").trim();
    monoStack = `${v ? `${v}, ` : ""}ui-monospace, SFMono-Regular, Menlo, monospace`;
  }
  return `${weight} ${px}px ${monoStack || "monospace"}`;
}

/**
 * Calls `cb` once the web fonts are ready (immediately if they already are).
 * Canvas text is rasterised at draw time, so figures re-render their static
 * layers when Geist Mono arrives. Returns a disposer.
 */
export function whenFontsReady(cb: () => void): () => void {
  if (typeof document === "undefined" || !document.fonts) return () => {};
  let live = true;
  if (document.fonts.status === "loaded") cb();
  else
    document.fonts.ready.then(() => {
      if (live) cb();
    });
  return () => {
    live = false;
  };
}

/** Glide (fast attack, long settle): the site's default ease, as a pure function. */
export const glide = (p: number) => {
  const q = 1 - Math.min(1, Math.max(0, p));
  return 1 - q * q * q * q;
};

/** Symmetric in-out (for things that travel, e.g. a frame resizing). */
export const swift = (p: number) => {
  const x = Math.min(1, Math.max(0, p));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Touch-tap detection on an element: a touch that ends near where it started,
 * quickly, and was not cancelled by the browser taking over for a scroll.
 * Mouse and pen clicks are handled elsewhere (Canvas2D's onPointerDown).
 */
export function attachTouchTap(el: HTMLElement, onTap: (x: number, y: number) => void) {
  let id = -1;
  let sx = 0;
  let sy = 0;
  let st = 0;
  const down = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || !(e.target instanceof HTMLCanvasElement)) return;
    id = e.pointerId;
    sx = e.clientX;
    sy = e.clientY;
    st = performance.now();
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12 || performance.now() - st > 600) return;
    const r = el.getBoundingClientRect();
    onTap(e.clientX - r.left, e.clientY - r.top);
  };
  const cancel = () => {
    id = -1;
  };
  el.addEventListener("pointerdown", down, { passive: true });
  el.addEventListener("pointerup", up, { passive: true });
  el.addEventListener("pointercancel", cancel, { passive: true });
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", cancel);
  };
}

/**
 * Asks a <Canvas2D> to repaint when its loop is not running. With motion
 * allowed the loop runs whenever the canvas is on screen and picks up a dirty
 * flag by itself (and resumes when scrolled back to), so this only acts under
 * reduced motion, where <Canvas2D> repaints on pointer events alone. It nudges
 * with a synthetic pointerleave, which also clears a hover: acceptable there.
 */
export function requestRepaint(canvas: HTMLCanvasElement | null | undefined) {
  if (!canvas || !window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  canvas.dispatchEvent(new PointerEvent("pointerleave", { bubbles: false }));
}

/**
 * The chapter numeral: a giant outlined "02" drawn on a canvas as a stack of
 * echoes receding into depth, and the thing the camera flies through when a
 * chapter begins.
 *
 * One rule draws everything: a layer's scale k is its depth.
 *   k = exp(fly · ZOOM) / RATIO^i          layer i sits RATIO× further back
 *   alpha ∝ k^3.2  (k ≤ 1)                 far is faint (atmospheric perspective)
 *   alpha → 0 as k passes ~10              it has gone past the camera
 * At rest (fly = 0) that is the numeral with a few fainter copies behind it.
 * As fly goes 0 → 1 every layer grows about the centre of the first digit's
 * counter, so the viewer passes THROUGH the zero, and the echoes behind arrive
 * and pass in turn. The layer crossing the camera turns violet.
 *
 * Canvas, not DOM text: hairlines stay 1px and crisp at any scale, nothing is
 * re-rasterised by the compositor, and a frame costs a handful of strokes. It
 * only draws when asked (enter tween / scroll scrub), never on its own loop.
 */

const LAYERS = 10;
const RATIO = 1.24;
const ZOOM = Math.log(18);
const PAPER: [number, number, number] = [236, 235, 230];
const VIOLET: [number, number, number] = [182, 171, 255];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export type Numeral = {
  /** enter: 0 → 1 once (arrives from depth). fly: 0 → 1 (the camera passes through). */
  draw: (enter: number, fly: number) => void;
  /** Re-measure the host and redraw the last frame. */
  resize: () => void;
  /** The vanishing point (centre of the first digit's counter), in host px. */
  origin: () => { x: number; y: number };
  dispose: () => void;
};

export function createNumeral(canvas: HTMLCanvasElement, host: HTMLElement, text: string): Numeral {
  const ctx = canvas.getContext("2d");
  let w = 0;
  let h = 0;
  let dpr = 1;
  let family = "sans-serif";
  let lastEnter = 0;
  let lastFly = 0;
  let disposed = false;
  // glyph metrics at 1px font size
  let firstWidth = 0.6;
  let capHeight = 0.7;

  const layout = () => {
    const wide = w >= 1024;
    // desktop: the numeral owns the right half. Smaller screens: the lower
    // right, in the space the left-aligned copy leaves free.
    const size = wide ? Math.min(h * 0.64, w * 0.38) : Math.min(w * 0.5, h * 0.3);
    return { size, x: wide ? w * 0.685 : w * 0.66, y: wide ? h * 0.5 : h * 0.82 };
  };

  const measure = () => {
    const r = host.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width));
    h = Math.max(1, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    family = getComputedStyle(document.documentElement).getPropertyValue("--font-host-grotesk").trim() || "sans-serif";
    if (ctx) {
      ctx.font = `600 200px ${family}`;
      const m = ctx.measureText(text.charAt(0));
      firstWidth = m.width / 200;
      capHeight = (m.actualBoundingBoxAscent || 140) / 200;
    }
  };

  const draw = (enter: number, fly: number) => {
    lastEnter = enter;
    lastFly = fly;
    if (!ctx || disposed) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (enter <= 0.001) return;
    const { size, x, y } = layout();
    // arriving: the whole stack settles forward the last 12% of its scale
    const settle = 0.88 + 0.12 * (1 - Math.pow(1 - clamp01(enter), 3));
    // the last stretch of the fly-through clears the frame: we are through
    const cleared = 1 - smoothstep(0.8, 0.99, fly);
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.lineWidth = 1;
    for (let i = LAYERS - 1; i >= 0; i--) {
      const k = (Math.exp(fly * ZOOM) / Math.pow(RATIO, i)) * settle;
      if (k < 0.2 || k > 12) continue;
      // far layers appear first, the numeral itself last
      const s = ((LAYERS - 1 - i) / (LAYERS - 1)) * 0.5;
      const born = smoothstep(s, s + 0.5, enter);
      const depth = k <= 1 ? Math.pow(k, 3.2) : 1;
      const passing = 1 - smoothstep(3, 11, k);
      const alpha = 0.4 * depth * passing * born * cleared;
      if (alpha < 0.004) continue;
      const v = smoothstep(1.5, 4.5, k);
      const r = Math.round(PAPER[0] + (VIOLET[0] - PAPER[0]) * v);
      const g = Math.round(PAPER[1] + (VIOLET[1] - PAPER[1]) * v);
      const b = Math.round(PAPER[2] + (VIOLET[2] - PAPER[2]) * v);
      const px = size * k;
      ctx.font = `600 ${px}px ${family}`;
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      ctx.strokeText(text, x - (firstWidth * px) / 2, y + (capHeight * px) / 2);
    }
  };

  const resize = () => {
    if (disposed) return;
    measure();
    draw(lastEnter, lastFly);
  };

  measure();
  // the webfont may arrive after the first measure
  document.fonts?.ready.then(resize).catch(() => {});

  return {
    draw,
    resize,
    origin: () => {
      const { x, y } = layout();
      return { x, y };
    },
    dispose: () => {
      disposed = true;
    },
  };
}

/**
 * FIG. 4 geometry: one landing page laid out at three breakpoints, in CSS px
 * of each viewport, so every dimension the figure prints is the drawing's own.
 *
 *   1440 × 900   12 cols · gutter 24 · margin 120   (container 1200)
 *    768 × 1024   8 cols · gutter 24 · margin 32
 *    390 × 844    4 cols · gutter 16 · margin 16
 *
 * The same 35 elements exist at every breakpoint (the frame, 6 blocks and
 * their details), so a reflow is an element-wise interpolation: nav links fold
 * into a menu icon, the hero stacks, the feature row goes 3-up → 2 + 1 → a
 * list, and on a phone the third card and the footer drop below the fold.
 *
 * Pure data, no React, no canvas.
 */

export type Rect = readonly [x: number, y: number, w: number, h: number];
export type Kind = "frame" | "block" | "bar" | "line" | "image" | "cta";
type Tri<T> = readonly [T, T, T];

export type Breakpoint = {
  vw: number;
  vh: number;
  cols: number;
  gutter: number;
  margin: number;
};

export const BPS: readonly Breakpoint[] = [
  { vw: 1440, vh: 900, cols: 12, gutter: 24, margin: 120 },
  { vw: 768, vh: 1024, cols: 8, gutter: 24, margin: 32 },
  { vw: 390, vh: 844, cols: 4, gutter: 16, margin: 16 },
];

/** Auto-play order: a window dragged narrower, then wider again. */
export const CYCLE = [0, 1, 2, 1] as const;

export type Block = { name: string; spec: Tri<string> };

export const BLOCKS: readonly Block[] = [
  { name: "header", spec: ["full-bleed · sticky", "full-bleed · sticky", "full-bleed · sticky"] },
  { name: "hero", spec: ["cols 1–12", "cols 1–8", "cols 1–4"] },
  { name: "card 1", spec: ["cols 1–4", "cols 1–4", "cols 1–4"] },
  { name: "card 2", spec: ["cols 5–8", "cols 5–8", "cols 1–4"] },
  { name: "card 3", spec: ["cols 9–12", "cols 1–8", "cols 1–4"] },
  { name: "footer", spec: ["full-bleed", "full-bleed", "full-bleed"] },
];

export type El = {
  kind: Kind;
  /** index into BLOCKS (-1: the viewport frame) */
  block: number;
  r: Tri<Rect>;
  /** opacity per breakpoint */
  a: Tri<number>;
};

const el = (kind: Kind, block: number, r: Tri<Rect>, a: Tri<number> = [1, 1, 1]): El => ({ kind, block, r, a });

type Detail = { kind: Kind; r: Tri<Rect> };

const off = (r: Rect, o: readonly [number, number]): Rect => [r[0] + o[0], r[1] + o[1], r[2], r[3]];

/** a card's details (image, title, two lines), offset per breakpoint */
function details(block: number, src: readonly Detail[], d: Tri<readonly [number, number]>): El[] {
  return src.map((k) => el(k.kind, block, [off(k.r[0], d[0]), off(k.r[1], d[1]), off(k.r[2], d[2])]));
}

/** card 1's details (cards 2 and 3 are offsets of these) */
const CARD: readonly Detail[] = [
  { kind: "image", r: [[136, 608, 352, 100], [48, 584, 308, 84], [28, 512, 116, 124]] },
  { kind: "bar", r: [[136, 728, 176, 14], [48, 684, 160, 13], [160, 524, 150, 12]] },
  { kind: "line", r: [[136, 756, 300, 5], [48, 710, 270, 5], [160, 550, 198, 5]] },
  { kind: "line", r: [[136, 770, 236, 5], [48, 724, 210, 5], [160, 563, 150, 5]] },
];

/** card 3 is a full-width horizontal card on tablets */
const CARD3: readonly Detail[] = [
  { kind: "image", r: [[952, 608, 352, 100], [48, 796, 220, 100], [28, 840, 116, 124]] },
  { kind: "bar", r: [[952, 728, 176, 14], [292, 812, 200, 13], [160, 852, 150, 12]] },
  { kind: "line", r: [[952, 756, 300, 5], [292, 840, 400, 5], [160, 878, 198, 5]] },
  { kind: "line", r: [[952, 770, 236, 5], [292, 854, 320, 5], [160, 891, 150, 5]] },
];

export const ELS: readonly El[] = [
  el("frame", -1, [[0, 0, 1440, 900], [0, 0, 768, 1024], [0, 0, 390, 844]]),

  // header: logo, nav (folds into a menu icon), CTA (gone on phones)
  el("block", 0, [[0, 0, 1440, 72], [0, 0, 768, 64], [0, 0, 390, 56]]),
  el("bar", 0, [[120, 27, 104, 18], [32, 23, 96, 18], [16, 19, 88, 18]]),
  el("line", 0, [[904, 34, 56, 4], [712, 25, 24, 2.5], [350, 21, 24, 2.5]]),
  el("line", 0, [[992, 34, 56, 4], [712, 31, 24, 2.5], [350, 27, 24, 2.5]]),
  el("line", 0, [[1080, 34, 56, 4], [712, 37, 24, 2.5], [350, 33, 24, 2.5]]),
  el("cta", 0, [[1184, 18, 136, 36], [576, 16, 112, 32], [302, 18, 40, 20]], [1, 1, 0]),

  // hero: two columns → stacked → stacked with a full-width CTA
  el("block", 1, [[120, 112, 1200, 440], [32, 96, 704, 440], [16, 72, 358, 412]]),
  el("bar", 1, [[168, 172, 456, 40], [64, 136, 520, 34], [36, 96, 290, 28]]),
  el("bar", 1, [[168, 224, 336, 40], [64, 180, 380, 34], [36, 130, 210, 28]]),
  el("line", 1, [[168, 296, 444, 6], [64, 236, 560, 6], [36, 174, 318, 5]]),
  el("line", 1, [[168, 314, 400, 6], [64, 252, 500, 6], [36, 187, 270, 5]]),
  el("line", 1, [[168, 332, 424, 6], [64, 268, 532, 6], [36, 200, 300, 5]]),
  el("cta", 1, [[168, 376, 168, 48], [64, 296, 152, 40], [36, 222, 318, 44]]),
  el("image", 1, [[732, 160, 540, 344], [64, 360, 640, 144], [36, 286, 318, 178]]),

  // feature row: 3-up → 2 + 1 → a list
  el("block", 2, [[120, 592, 384, 200], [32, 568, 340, 188], [16, 500, 358, 148]]),
  ...details(2, CARD, [[0, 0], [0, 0], [0, 0]]),
  el("block", 3, [[528, 592, 384, 200], [396, 568, 340, 188], [16, 664, 358, 148]]),
  ...details(3, CARD, [[408, 0], [364, 0], [0, 164]]),
  el("block", 4, [[936, 592, 384, 200], [32, 780, 704, 132], [16, 828, 358, 148]]),
  ...details(4, CARD3, [[0, 0], [0, 0], [0, 0]]),

  // footer
  el("block", 5, [[0, 832, 1440, 68], [0, 944, 768, 80], [0, 992, 390, 148]]),
  el("bar", 5, [[120, 859, 80, 14], [32, 977, 80, 14], [16, 1016, 80, 14]]),
  el("line", 5, [[1040, 864, 72, 4], [472, 982, 72, 4], [16, 1048, 96, 4]]),
  el("line", 5, [[1144, 864, 72, 4], [568, 982, 72, 4], [16, 1064, 96, 4]]),
  el("line", 5, [[1248, 864, 72, 4], [664, 982, 72, 4], [16, 1080, 96, 4]]),
];

/** column rects (page px, full viewport height) of a breakpoint's layout grid */
export function columns(bp: Breakpoint): [x: number, w: number][] {
  const inner = bp.vw - 2 * bp.margin;
  const w = (inner - (bp.cols - 1) * bp.gutter) / bp.cols;
  return Array.from({ length: bp.cols }, (_, i) => [bp.margin + i * (w + bp.gutter), w]);
}

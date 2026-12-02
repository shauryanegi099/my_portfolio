/**
 * SCROLL TIMELINE: maps the page's scroll position to the particle film.
 *
 * Coordinates: `s = scrollY + 0.5 · viewportHeight`, the document position
 * under the middle of the viewport. A section "begins" when its top crosses
 * the middle of the screen.
 *
 * The film is a continuous parameter φ ∈ [0, 9] over the ten formations:
 *   integer φ   a formation holds
 *   k + t       morphing k → k + 1 (t ∈ (0, 1))
 * Morphs happen across section boundaries (the end of one section into the
 * start of the next) and inside the three sections that own two formations
 * (opening: dust → title card, ch-beginning: screen → lattice,
 * ch-lazybull: paths → distribution).
 * Window sizes scale with the sections but are clamped in viewport units, and
 * collisions are resolved, so it stays sane while chapter heights change.
 *
 * The opening is a title sequence: the dust condenses into the title card
 * while the opening sentence is still passing the lens (so the title is what
 * the sentence clears to reveal), holds, then becomes the CRT. title → screen
 * ends exactly as chapter 01 reaches mid-screen: from there the camera carries
 * the CRT up and out with the chapter slate (poses.ts), so it has to be whole
 * by then.
 */
import { STAGE_SECTIONS } from "./stageBus";

export type Box = { top: number; height: number } | null;
export type Span = { lo: number; hi: number };

export type Timeline = {
  vh: number;
  start: number[];
  end: number[];
  windows: Span[];
  reveal: Span;
};

const SECTIONS = STAGE_SECTIONS.length;

/** Section index that owns each formation (dust, title, screen … network). */
export const FORMATION_SECTION = [0, 0, 1, 1, 2, 3, 4, 4, 5, 6] as const;

/**
 * Outgoing share of the ending section, incoming share of the next. A zero
 * incoming share ends the morph exactly at the section start.
 */
const OUT = [0.3, 0.16, 0.2, 0.3, 0.1, 0.24, 0];
const IN = [0, 0, 0.1, 0.24, 0.12, 0.16, 0.3];
const OUT_VH: [number, number] = [0.35, 1.1];
const IN_VH: [number, number] = [0.15, 0.6];

type Morph = { into: number } | { sec: number; a: number; b: number };
const MORPHS: Morph[] = [
  { sec: 0, a: 0.36, b: 0.53 }, // dust → title card: behind the sentence as it passes
  { into: 1 }, // title → screen
  { sec: 1, a: 0.4, b: 0.6 }, // screen → lattice: the device's code era
  { into: 2 }, // lattice → surface
  { into: 3 }, // surface → blueprint
  { into: 4 }, // blueprint → paths
  { sec: 4, a: 0.63, b: 0.79 }, // paths → distribution: while the insight resolves
  { into: 5 }, // distribution → constellation
  { into: 6 }, // constellation → network
];
/** Indices into MORPHS (and so into the windows). */
const INTO_PATHS = 5;
const INTO_DISTRIBUTION = 6;
/** The paths draw left → right through this share of ch-lazybull. */
const REVEAL_END = 0.55;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const clamp01 = (v: number) => clamp(v, 0, 1);

export function buildTimeline(boxes: Box[], vh: number, docH: number): Timeline {
  const start: number[] = [];
  let prev = 0;
  for (let i = 0; i < SECTIONS; i++) {
    const b = boxes[i];
    const s = b ? Math.max(prev, b.top) : prev;
    start.push(s);
    prev = s;
  }
  const end = start.map((s, i) => (i < SECTIONS - 1 ? start[i + 1] : Math.max(s, docH)));
  const L = start.map((s, i) => Math.max(0, end[i] - s));

  const windows: Span[] = MORPHS.map((m) => {
    if ("into" in m) {
      const i = m.into;
      const b = start[i];
      const wOut = Math.min(clamp(OUT[i - 1] * L[i - 1], OUT_VH[0] * vh, OUT_VH[1] * vh), 0.7 * L[i - 1]);
      const wIn = IN[i] > 0 ? Math.min(clamp(IN[i] * L[i], IN_VH[0] * vh, IN_VH[1] * vh), 0.5 * L[i]) : 0;
      return { lo: b - wOut, hi: b + wIn };
    }
    return { lo: start[m.sec] + m.a * L[m.sec], hi: start[m.sec] + m.b * L[m.sec] };
  });

  // keep windows ordered with a short hold between them
  const gap = 0.06 * vh;
  for (let k = 1; k < windows.length; k++) {
    const a = windows[k - 1];
    const b = windows[k];
    if (b.lo < a.hi + gap) {
      const c = clamp((a.hi + b.lo) / 2, a.lo, Math.max(a.lo, b.hi));
      a.hi = Math.max(a.lo, c - gap / 2);
      b.lo = Math.max(a.hi, Math.min(b.hi, c + gap / 2));
      if (b.hi < b.lo) b.hi = b.lo;
    }
  }

  const w4 = windows[INTO_PATHS];
  const revealLo = w4.lo + 0.75 * (w4.hi - w4.lo);
  const revealHi = Math.min(windows[INTO_DISTRIBUTION].lo, Math.max(revealLo, start[4] + REVEAL_END * L[4]));
  return { vh, start, end, windows, reveal: { lo: revealLo, hi: Math.max(revealLo, revealHi) } };
}

/** Continuous formation index φ ∈ [0, 9]. */
export function phiAt(tl: Timeline, s: number): number {
  const w = tl.windows;
  for (let k = 0; k < w.length; k++) {
    if (s < w[k].lo) return k;
    if (s < w[k].hi) return k + (s - w[k].lo) / (w[k].hi - w[k].lo);
  }
  return w.length;
}

/** 0 → 1 as the Monte Carlo front sweeps across the chart. */
export function revealAt(tl: Timeline, s: number): number {
  const r = tl.reveal;
  if (r.hi - r.lo < 1) return s >= r.hi ? 1 : 0;
  return clamp01((s - r.lo) / (r.hi - r.lo));
}

export function sectionProgress(tl: Timeline, i: number, s: number): number {
  const l = tl.end[i] - tl.start[i];
  if (l < 1) return s >= tl.start[i] ? 1 : 0;
  return clamp01((s - tl.start[i]) / l);
}

/** 0 at the top of the page → 1 when chapter 01 reaches mid-screen. */
export function openingProgress(tl: Timeline, s: number): number {
  const span = tl.start[1] - 0.5 * tl.vh;
  if (span < 1) return 1;
  return clamp01((s - 0.5 * tl.vh) / span);
}

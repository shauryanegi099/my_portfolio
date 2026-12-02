/**
 * FORMATIONS: the ten shapes the /about particle film reorganises into.
 *
 * Pure and deterministic: every generator is seeded (mulberry32), so a given
 * particle count + orientation always produces the same film. (One exception:
 * the title card is sampled from the page's own typeface, so it follows the
 * font the browser actually loaded.) Each formation is
 *   pos: Float32Array(N * 3)   target positions (world units, y up, z to camera)
 *   tag: Float32Array(N)       per-particle role, read by the shader per kind
 *
 * Index order is chosen so morphs read as intentional, not as noise:
 *   dust → screen → lattice → surface → blueprint    sorted by x (slices flow into slices)
 *   paths → distribution                             path-major; paths ranked by terminal
 *                                                    value, so each path folds into its bin
 *   distribution → constellation → network          sorted by displayed y
 *
 * Tag meanings per formation (the shader switches on them):
 *   dust          0 volume · 1 floor grid · 2 far field
 *   title         0 letterform · 1 ambient dust
 *   screen        0 phosphor scanlines · 1 bezel/body · 2 glyph dots · 3 caret
 *   lattice       0 window chrome · 1 window content · 2 rack node · 3 rack edge · 4 accent · 5 ambient
 *   surface       0 grid · 1 filler
 *   blueprint     0 outline · 1 content · 2 dimensions · 3 paper grid · 4 guides
 *   paths         j ≥ 0 path index · -1 time axis · -2 value axis · -4 S₀ reference
 *   distribution  j ≥ 0 path row · -3 density envelope · -2 value axis · -5 mean marker
 *   constellation 0 star · 1..5 anchor (achievement i + 1) · 6 chart line
 *   network       0 spiral arm · 1 bulge · 2 shell node · 3 shell edge · 4 outflow
 */
import { beginning, opening } from "@/content/story";

export type Vec3 = [number, number, number];
type Seg = [number, number, number, number, number, number];
type Seg2 = [number, number, number, number];
type Map2 = (u: number, v: number) => Vec3;

/** The film, in order. */
export const F = {
  dust: 0,
  title: 1,
  screen: 2,
  lattice: 3,
  surface: 4,
  blueprint: 5,
  paths: 6,
  distribution: 7,
  constellation: 8,
  network: 9,
} as const;

export const FORMATION_COUNT = 10;

/**
 * Shader / camera "kind" of each formation, in film order. Kinds were numbered
 * before the title card joined the film, so it is kind 9 while sitting second.
 */
export const KIND = [0, 9, 1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Tilt of the network's galactic disk (radians about x). Applied in the shader. */
export const NET_TILT = 0.95;

export type Formation = { pos: Float32Array; tag: Float32Array };

/** Chart frame shared by `paths` + `distribution` and the reveal shader. */
export type PathFrame = {
  origin: Vec3; // S₀ at t = 0
  tAxis: Vec3; // unit vector, time
  vAxis: Vec3; // unit vector, value
  len: number; // world length of t ∈ [0, 1]
  drift: number; // mean value offset at t = 1 (value units)
  minSpread: number; // the front never collapses tighter than this
  pathCount: number;
  steps: number;
};

/* ------------------------------------------------------------------------ */
/* PRNG + helpers                                                            */
/* ------------------------------------------------------------------------ */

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

function gaussian(rand: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    let u = 0;
    while (u <= 1e-12) u = rand();
    const v = rand();
    const m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(2 * Math.PI * v);
    return m * Math.cos(2 * Math.PI * v);
  };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Inverse standard normal CDF (Acklam). Used for stratified terminal values. */
function invNorm(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - lo) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Fixed-capacity point set (positions + tags). */
class Pts {
  readonly n: number;
  readonly pos: Float32Array;
  readonly tag: Float32Array;
  c = 0;
  constructor(n: number) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.tag = new Float32Array(n);
  }
  add(x: number, y: number, z: number, t: number) {
    if (this.c >= this.n) return;
    const o = this.c * 3;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.tag[this.c] = t;
    this.c++;
  }
  get left() {
    return this.n - this.c;
  }
}

const seg = (a: Vec3, b: Vec3): Seg => [a[0], a[1], a[2], b[0], b[1], b[2]];
const mapSegs = (map: Map2, list: Seg2[]): Seg[] => list.map(([u0, v0, u1, v1]) => seg(map(u0, v0), map(u1, v1)));

/** Spread `count` points evenly (by arc length) along a list of segments. */
function stroke(p: Pts, segs: Seg[], count: number, tag: number, rand: () => number, jitter = 0.004) {
  if (count <= 0 || segs.length === 0) return;
  let total = 0;
  const lens = segs.map((s) => {
    const l = Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]);
    total += l;
    return l;
  });
  if (total <= 0) return;
  const step = total / count;
  let d = rand() * step;
  let si = 0;
  let acc = 0;
  for (let i = 0; i < count; i++) {
    while (si < segs.length - 1 && d > acc + lens[si]) {
      acc += lens[si];
      si++;
    }
    const s = segs[si];
    const f = lens[si] > 0 ? clamp((d - acc) / lens[si], 0, 1) : 0;
    p.add(
      s[0] + (s[3] - s[0]) * f + (rand() - 0.5) * jitter,
      s[1] + (s[4] - s[1]) * f + (rand() - 0.5) * jitter,
      s[2] + (s[5] - s[2]) * f + (rand() - 0.5) * jitter,
      tag,
    );
    d += step;
  }
}

/* 2D primitives in a local (u, v) plane */
const rect2 = (u0: number, v0: number, u1: number, v1: number): Seg2[] => [
  [u0, v0, u1, v0],
  [u1, v0, u1, v1],
  [u1, v1, u0, v1],
  [u0, v1, u0, v0],
];

function circle2(cu: number, cv: number, r: number, k = 10): Seg2[] {
  const out: Seg2[] = [];
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    const b = ((i + 1) / k) * Math.PI * 2;
    out.push([cu + Math.cos(a) * r, cv + Math.sin(a) * r, cu + Math.cos(b) * r, cv + Math.sin(b) * r]);
  }
  return out;
}

function dashed2(u0: number, v0: number, u1: number, v1: number, dash: number, gap: number): Seg2[] {
  const len = Math.hypot(u1 - u0, v1 - v0);
  const out: Seg2[] = [];
  if (len <= 0) return out;
  const du = (u1 - u0) / len;
  const dv = (v1 - v0) / len;
  for (let d = 0; d < len; d += dash + gap) {
    const e = Math.min(len, d + dash);
    out.push([u0 + du * d, v0 + dv * d, u0 + du * e, v0 + dv * e]);
  }
  return out;
}

const cross2 = (u0: number, v0: number, u1: number, v1: number): Seg2[] => [
  [u0, v0, u1, v1],
  [u0, v1, u1, v0],
];

/** A "bold" text line: three hairlines stacked. */
function thick2(u0: number, v: number, u1: number, w = 0.026, k = 3): Seg2[] {
  const out: Seg2[] = [];
  for (let i = 0; i < k; i++) {
    const o = (i / (k - 1) - 0.5) * w;
    out.push([u0, v + o, u1, v + o]);
  }
  return out;
}

function roundRect2(w: number, h: number, r: number, steps = 7): Seg2[] {
  const hw = w / 2;
  const hh = h / 2;
  const pts: [number, number][] = [];
  const corners: [number, number, number][] = [
    [hw - r, hh - r, 0],
    [-hw + r, hh - r, 0.5 * Math.PI],
    [-hw + r, -hh + r, Math.PI],
    [hw - r, -hh + r, 1.5 * Math.PI],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * 0.5 * Math.PI;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return pts.map((pt, i) => {
    const q = pts[(i + 1) % pts.length];
    return [pt[0], pt[1], q[0], q[1]] as Seg2;
  });
}

/** Horizontal / vertical dimension callouts (blueprint style). */
function dimH(u0: number, u1: number, v: number, gap: number): Seg2[] {
  const m = (u0 + u1) / 2;
  const a = 0.11;
  return [
    [u0, v, m - gap, v],
    [m + gap, v, u1, v],
    [u0, v - 0.1, u0, v + 0.1],
    [u1, v - 0.1, u1, v + 0.1],
    [u0, v, u0 + a, v + a * 0.42],
    [u0, v, u0 + a, v - a * 0.42],
    [u1, v, u1 - a, v + a * 0.42],
    [u1, v, u1 - a, v - a * 0.42],
  ];
}
function dimV(v0: number, v1: number, u: number, gap: number): Seg2[] {
  const m = (v0 + v1) / 2;
  const a = 0.11;
  return [
    [u, v0, u, m - gap],
    [u, m + gap, u, v1],
    [u - 0.1, v0, u + 0.1, v0],
    [u - 0.1, v1, u + 0.1, v1],
    [u, v0, u + a * 0.42, v0 + a],
    [u, v0, u - a * 0.42, v0 + a],
    [u, v1, u + a * 0.42, v1 - a],
    [u, v1, u - a * 0.42, v1 - a],
  ];
}

/** Rigid placement of a local plane: in-plane roll, tilt about x, yaw about y. */
function planeMap(rx: number, ry: number, rz: number, off: Vec3): Map2 {
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  return (u, v) => {
    const x0 = u * cz - v * sz;
    const y0 = u * sz + v * cz;
    const y1 = y0 * cx;
    const z1 = y0 * sx;
    return [off[0] + x0 * cy + z1 * sy, off[1] + y1, off[2] - x0 * sy + z1 * cy];
  };
}

/** Fill unused slots with jittered copies, then order indices by `key`. */
function finish(p: Pts, rand: () => number, key: ((x: number, y: number, z: number) => number) | null): Formation {
  const filled = p.c;
  while (p.c < p.n) {
    const src = filled > 0 ? Math.floor(rand() * filled) : 0;
    const o = src * 3;
    p.add(
      p.pos[o] + (rand() - 0.5) * 0.02,
      p.pos[o + 1] + (rand() - 0.5) * 0.02,
      p.pos[o + 2] + (rand() - 0.5) * 0.02,
      p.tag[src],
    );
  }
  if (!key) return { pos: p.pos, tag: p.tag };
  const n = p.n;
  const keys = new Float32Array(n);
  for (let i = 0; i < n; i++) keys[i] = key(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]);
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  idx.sort((a, b) => keys[a] - keys[b]);
  const pos = new Float32Array(n * 3);
  const tag = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = idx[i];
    pos[i * 3] = p.pos[s * 3];
    pos[i * 3 + 1] = p.pos[s * 3 + 1];
    pos[i * 3 + 2] = p.pos[s * 3 + 2];
    tag[i] = p.tag[s];
  }
  return { pos, tag };
}

const byX = (x: number) => x;
const byY = (_x: number, y: number) => y;

/* ------------------------------------------------------------------------ */
/* 1. DUST: a deep drifting volume over a faint dotted floor (opening)      */
/* ------------------------------------------------------------------------ */
function dust(n: number, portrait: boolean): Formation {
  const rand = mulberry32(0x0d057);
  const g = gaussian(rand);
  const p = new Pts(n);
  const sx = portrait ? 0.62 : 1;
  const nFloor = Math.round(n * 0.34);
  const nFar = Math.round(n * 0.08);
  const nClump = Math.round(n * 0.17);
  const nVol = n - nFloor - nFar - nClump;

  // floor: a plane of registration crosses receding to the horizon (the
  // instrument's measuring surface), one "+" per lattice point
  const fy = -2.7;
  const sp = n >= 20000 ? 1.3 : n >= 12000 ? 1.55 : 1.9;
  const xMax = 13 * sx;
  const arm = 0.095;
  const crosses: Seg[] = [];
  for (let z = 6; z >= -30; z -= sp) {
    for (let x = -xMax; x <= xMax + 1e-6; x += sp) {
      crosses.push([x - arm, fy, z, x + arm, fy, z], [x, fy, z - arm, x, fy, z + arm]);
    }
  }
  stroke(p, crosses, nFloor, 1, rand, 0.004);

  // a deep volume, densest in the middle distance, widening with depth
  for (let i = 0; i < nVol; i++) {
    const z = 5 - Math.pow(rand(), 0.7) * 24;
    const spread = 1 + (6 - z) * 0.05;
    p.add(g() * 4.2 * spread * sx, g() * 1.7 * spread + 0.6, z, 0);
  }
  // nebular clumps: structure in the dust
  const clumps = Array.from({ length: 8 }, () => ({
    x: (rand() * 2 - 1) * 8 * sx,
    y: -0.6 + rand() * 4,
    z: -4 - rand() * 14,
    s: 0.5 + rand() * 1.2,
    w: 0.4 + rand(),
  }));
  const wsum = clumps.reduce((a, c) => a + c.w, 0);
  for (const c of clumps) {
    const cnt = Math.round((nClump * c.w) / wsum);
    for (let i = 0; i < cnt; i++) p.add(c.x + g() * c.s, c.y + g() * c.s * 0.55, c.z + g() * c.s * 1.3, 0);
  }
  // far field
  while (p.left > 0) p.add((rand() * 2 - 1) * 30 * sx, -6 + rand() * 20, -24 - rand() * 18, 2);
  return finish(p, rand, byX);
}

/* ------------------------------------------------------------------------ */
/* 2. TITLE: the film's title card, set in the page's typeface (opening)    */
/* ------------------------------------------------------------------------ */

/** Break a short title into two balanced lines at a word boundary. */
function titleLines(text: string): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length < 3) return [text.trim()];
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

/**
 * Rasterise lines of text in the page's display face and sample ~count points
 * from the letterforms on a jittered grid (even coverage, no clumps). Returns
 * [x, y] pairs in px, centred, y up; null when there is no canvas to draw on.
 */
function sampleText(lines: string[], count: number, rand: () => number): { pts: number[]; width: number } | null {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-host-grotesk").trim() || "sans-serif";
  const fs = 160;
  const lh = fs * 1.02;
  const pad = 24;
  const setType = () => {
    ctx.font = `500 ${fs}px ${family}`;
    // the site's display tracking, where the canvas supports it
    if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${-0.035 * fs}px`;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "center";
  };
  setType();
  const width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width)));
  const W = width + pad * 2;
  const H = Math.ceil(lh * lines.length) + pad * 2;
  cv.width = W;
  cv.height = H;
  setType(); // resizing a canvas resets its state
  ctx.fillStyle = "#fff";
  lines.forEach((l, i) => ctx.fillText(l, W / 2, pad + fs * 0.8 + i * lh));
  const data = ctx.getImageData(0, 0, W, H).data;
  let filled = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 127) filled++;
  if (filled < 200) return null;
  const step = Math.max(1, Math.sqrt(filled / Math.max(1, count)));
  const pts: number[] = [];
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const xi = Math.min(W - 1, Math.floor(x + rand() * step));
      const yi = Math.min(H - 1, Math.floor(y + rand() * step));
      if (data[(yi * W + xi) * 4 + 3] > 127) pts.push(xi - W / 2, H / 2 - yi);
    }
  }
  return { pts, width };
}

function title(n: number, portrait: boolean): Formation {
  const rand = mulberry32(0x717e);
  const g = gaussian(rand);
  const p = new Pts(n);
  // deep in the dust the opening camera flies into
  const Z = -9;
  const Y = portrait ? 0.3 : 0.1;
  const sampled = sampleText(titleLines(opening.tag), Math.round(n * 0.84), rand);
  if (sampled) {
    const scale = (portrait ? 4.1 : 9.6) / sampled.width;
    const { pts } = sampled;
    for (let i = 0; i < pts.length; i += 2) {
      p.add(pts[i] * scale, Y + pts[i + 1] * scale, Z + g() * 0.03, 0);
    }
  }
  // the dust it condensed out of
  const sx = portrait ? 0.5 : 1;
  while (p.left > 0) p.add(g() * 6.5 * sx, Y + g() * 2.6, Z + 1 - Math.pow(rand(), 0.8) * 9 + rand() * 6, 1);
  return finish(p, rand, byX);
}

/* ------------------------------------------------------------------------ */
/* 3. SCREEN: a CRT built from scanlines, typing the first session (ch1)    */
/* ------------------------------------------------------------------------ */
const SCREEN = { w: 5.6, h: 4.2, r: 0.34, bulge: 0.36 };

/** Barrel-curved glass: edges bow outward, the centre bulges toward camera. */
function screenMap(u: number, v: number, lift = 0): Vec3 {
  const nu = u / (SCREEN.w / 2);
  const nv = v / (SCREEN.h / 2);
  const x = u * (1 + 0.028 * (1 - nv * nv));
  const y = v * (1 + 0.028 * (1 - nu * nu));
  const z = SCREEN.bulge * (1 - 0.5 * (nu * nu + nv * nv)) + lift;
  return [x, y + 0.1, z];
}

/** 5×7 dot-matrix glyphs (lowercase + the punctuation the session needs). */
const GLYPHS: Record<string, string[]> = {
  a: [".....", ".....", ".###.", "....#", ".####", "#...#", ".####"],
  b: ["#....", "#....", "#.##.", "##..#", "#...#", "#...#", "####."],
  c: [".....", ".....", ".###.", "#....", "#....", "#...#", ".###."],
  d: ["....#", "....#", ".##.#", "#..##", "#...#", "#...#", ".####"],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  f: ["..##.", ".#..#", ".#...", "###..", ".#...", ".#...", ".#..."],
  g: [".....", ".####", "#...#", "#...#", ".####", "....#", ".###."],
  h: ["#....", "#....", "#.##.", "##..#", "#...#", "#...#", "#...#"],
  i: ["..#..", ".....", ".##..", "..#..", "..#..", "..#..", ".###."],
  j: ["...#.", ".....", "..##.", "...#.", "...#.", "#..#.", ".##.."],
  k: ["#....", "#....", "#..#.", "#.#..", "##...", "#.#..", "#..#."],
  l: [".##..", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  m: [".....", ".....", "##.#.", "#.#.#", "#.#.#", "#...#", "#...#"],
  n: [".....", ".....", "#.##.", "##..#", "#...#", "#...#", "#...#"],
  o: [".....", ".....", ".###.", "#...#", "#...#", "#...#", ".###."],
  p: [".....", ".....", "####.", "#...#", "####.", "#....", "#...."],
  q: [".....", ".....", ".##.#", "#..##", ".####", "....#", "....#"],
  r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
  s: [".....", ".....", ".###.", "#....", ".###.", "....#", "####."],
  t: [".#...", ".#...", "###..", ".#...", ".#...", ".#..#", "..##."],
  u: [".....", ".....", "#...#", "#...#", "#...#", "#..##", ".##.#"],
  v: [".....", ".....", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  w: [".....", ".....", "#...#", "#...#", "#.#.#", "#.#.#", ".#.#."],
  x: [".....", ".....", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  y: [".....", ".....", "#...#", "#...#", ".####", "....#", ".###."],
  z: [".....", ".....", "#####", "...#.", "..#..", ".#...", "#####"],
  ",": [".....", ".....", ".....", ".....", ".##..", "..#..", ".#..."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ">": [".#...", "..#..", "...#.", "....#", "...#.", "..#..", ".#..."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "'": [".##..", "..#..", ".#...", ".....", ".....", ".....", "....."],
};

function glyphDots(lines: readonly string[], pitch: number) {
  const dots: [number, number][] = [];
  const caret: [number, number][] = [];
  const lineH = pitch * 10.5;
  lines.forEach((line, li) => {
    [...line].forEach((ch, ci) => {
      const gl = GLYPHS[ch] ?? GLYPHS[ch.toLowerCase()];
      if (!gl) return;
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (gl[row][col] === "#") dots.push([(ci * 6 + col) * pitch, -(li * lineH + row * pitch)]);
        }
      }
    });
  });
  const last = Math.max(0, lines.length - 1);
  const cx = ((lines[last]?.length ?? 0) + 1) * 6;
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 5; col++) caret.push([(cx + col) * pitch, -(last * lineH + row * pitch)]);
  }
  return { dots, caret };
}

function screen(n: number): Formation {
  const rand = mulberry32(0x5c4ee);
  const g = gaussian(rand);
  const p = new Pts(n);
  const { w, h, r } = SCREEN;

  // the first session, typed in phosphor dots (copy from content/story.ts)
  const pitch = 0.037;
  const { dots, caret } = glyphDots(beginning.firstSession, pitch);
  const per = clamp(Math.floor((n * 0.11) / Math.max(1, dots.length + caret.length)), 1, 6);
  const ox = -w / 2 + 0.38;
  const oy = h / 2 - 0.42;
  const jit = pitch * 0.14;
  for (const [dx, dy] of dots) {
    for (let k = 0; k < per; k++) {
      const q = screenMap(ox + dx + g() * jit, oy + dy + g() * jit, 0.012);
      p.add(q[0], q[1], q[2], 2);
    }
  }
  for (const [dx, dy] of caret) {
    for (let k = 0; k < per; k++) {
      const q = screenMap(ox + dx + g() * jit, oy + dy + g() * jit, 0.012);
      p.add(q[0], q[1], q[2], 3);
    }
  }

  // bezel (inner lip + outer frame) and the tube's body receding behind
  const flat = (z: number, dy = 0): Map2 => (u, v) => [u, v + 0.1 + dy, z];
  stroke(p, mapSegs(flat(0.04), roundRect2(w + 0.18, h + 0.18, r + 0.06)), Math.round(n * 0.075), 1, rand, 0.006);
  stroke(p, mapSegs(flat(-0.16), roundRect2(w + 1.0, h + 1.0, r + 0.42)), Math.round(n * 0.085), 1, rand, 0.006);
  const bw = (w + 1.0) * 0.84;
  const bh = (h + 1.0) * 0.84;
  const bz = -1.1;
  const by = -0.06;
  const nBody = Math.round(n * 0.08);
  stroke(p, mapSegs(flat(bz, by), roundRect2(bw, bh, 0.3)), Math.round(nBody * 0.5), 1, rand, 0.006);
  const ow = (w + 1.0) / 2 - 0.3;
  const oh = (h + 1.0) / 2 - 0.3;
  const iw = bw / 2 - 0.12;
  const ih = bh / 2 - 0.12;
  const edges: Seg[] = [
    [ow, oh + 0.1, -0.16, iw, ih + 0.1 + by, bz],
    [-ow, oh + 0.1, -0.16, -iw, ih + 0.1 + by, bz],
    [-ow, -oh + 0.1, -0.16, -iw, -ih + 0.1 + by, bz],
    [ow, -oh + 0.1, -0.16, iw, -ih + 0.1 + by, bz],
  ];
  stroke(p, edges, nBody - Math.round(nBody * 0.5), 1, rand, 0.006);

  // phosphor: dotted scanlines inside the rounded glass, every 4th row hotter
  const ROWS = 58;
  const rest = p.left;
  for (let i = 0; i < rest; i++) {
    let row = Math.floor(rand() * ROWS);
    if (rand() < 0.22) row = Math.min(ROWS - 1, Math.floor(rand() * (ROWS / 4)) * 4 + 1);
    const v = h / 2 - ((row + 0.5) / ROWS) * h;
    const dy = Math.abs(v) - (h / 2 - r);
    const half = dy > 0 ? w / 2 - r + Math.sqrt(Math.max(0, r * r - dy * dy)) : w / 2;
    const q = screenMap((rand() * 2 - 1) * half, v + g() * 0.003);
    p.add(q[0], q[1], q[2], 0);
  }
  return finish(p, rand, byX);
}

/* ------------------------------------------------------------------------ */
/* 3. LATTICE: an engineering environment, windows floating at depth (ch1)  */
/* ------------------------------------------------------------------------ */
type PanelKind = "editor" | "browser" | "chart" | "terminal" | "tree";
type Panel = { kind: PanelKind; c: Vec3; w: number; h: number; ry: number; rx?: number };

// Landscape: windows ring the centre, where the DOM device floats, so they
// read around it instead of hiding behind it.
const PANELS_L: Panel[] = [
  { kind: "editor", c: [-3.7, 1.25, 0.3], w: 3.1, h: 2.2, ry: 0.34 },
  { kind: "tree", c: [-5.75, 0.55, -0.7], w: 0.9, h: 2.4, ry: 0.44 },
  { kind: "browser", c: [3.85, 1.7, -0.8], w: 2.9, h: 2.0, ry: -0.32 },
  { kind: "chart", c: [4.05, -1.5, 0.25], w: 2.6, h: 1.4, ry: -0.34 },
  { kind: "terminal", c: [-3.45, -1.95, 0.9], w: 2.8, h: 1.15, ry: 0.26, rx: -0.1 },
];
const PANELS_P: Panel[] = [
  { kind: "browser", c: [0.25, 2.75, -0.9], w: 2.9, h: 1.9, ry: -0.12 },
  { kind: "editor", c: [-0.15, 0.5, 0.3], w: 3.1, h: 2.3, ry: 0.16 },
  { kind: "tree", c: [-1.95, 0.5, -0.6], w: 0.8, h: 2.3, ry: 0.32 },
  { kind: "chart", c: [0.35, -1.5, 0.1], w: 2.6, h: 1.25, ry: -0.14 },
  { kind: "terminal", c: [-0.2, -3.05, 0.7], w: 2.8, h: 1.15, ry: 0.12, rx: -0.1 },
];

function panelMap(c: Vec3, ry: number, rx: number): Map2 {
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  return (u, v) => {
    const y1 = v * cx;
    const z1 = v * sx;
    return [c[0] + u * cy + z1 * sy, c[1] + y1, c[2] - u * sy + z1 * cy];
  };
}

function panelParts(kind: PanelKind, w: number, h: number, rand: () => number) {
  const hw = w / 2;
  const hh = h / 2;
  const bar = hh - 0.2;
  const border: Seg2[] = [...rect2(-hw, -hh, hw, hh), [-hw, bar, hw, bar]];
  const content: Seg2[] = [];
  const accent: Seg2[] = [];
  for (let i = 0; i < 3; i++) border.push(...circle2(-hw + 0.13 + i * 0.13, hh - 0.1, 0.03, 6));

  switch (kind) {
    case "editor": {
      const indent = [0, 1, 1, 2, 2, 3, 2, 1, 2, 2, 1, 0, 1, 1, 0, 0];
      let v = bar - 0.24;
      let i = 0;
      content.push([-hw + 0.3, bar, -hw + 0.3, -hh]);
      while (v > -hh + 0.12) {
        content.push([-hw + 0.08, v, -hw + 0.2, v]);
        const u0 = -hw + 0.4 + indent[i % indent.length] * 0.2;
        const end = u0 + (0.35 + rand() * 0.65) * (hw - 0.2 - u0);
        const target = i === 5 ? accent : content;
        let u = u0;
        while (u < end - 0.05) {
          const tok = Math.min(end, u + 0.12 + rand() * 0.5);
          target.push([u, v, tok, v]);
          u = tok + 0.07;
        }
        if (i === 5) accent.push(...rect2(end + 0.06, v - 0.06, end + 0.1, v + 0.06));
        v -= 0.155;
        i++;
      }
      break;
    }
    case "browser": {
      content.push(...rect2(-hw + 0.5, hh - 0.165, hw - 0.25, hh - 0.045));
      const top = bar - 0.12;
      content.push(...rect2(-hw + 0.18, 0.05, hw - 0.18, top));
      content.push(...thick2(-hw + 0.35, top - 0.3, 0.1, 0.02, 2), ...thick2(-hw + 0.35, top - 0.48, -0.5, 0.02, 2));
      accent.push(...thick2(-hw + 0.35, 0.2, -hw + 0.85, 0.03, 3));
      const cw = (w - 0.36 - 0.24) / 3;
      for (let c = 0; c < 3; c++) {
        const u0 = -hw + 0.18 + c * (cw + 0.12);
        content.push(...rect2(u0, -hh + 0.16, u0 + cw, -0.1), [u0 + 0.08, -0.32, u0 + cw - 0.15, -0.32]);
      }
      break;
    }
    case "chart": {
      const b0 = -hh + 0.16;
      const t0 = bar - 0.08;
      content.push([-hw + 0.18, b0, hw - 0.12, b0], [-hw + 0.18, b0, -hw + 0.18, t0]);
      for (let k = 1; k <= 3; k++) {
        const v = b0 + (k / 4) * (t0 - b0);
        content.push(...dashed2(-hw + 0.18, v, hw - 0.12, v, 0.05, 0.08));
      }
      const steps = 56;
      const ys: number[] = [];
      let y = 0;
      for (let k = 0; k <= steps; k++) {
        ys.push(y);
        y += (rand() - 0.46) * 0.5;
      }
      const lo = Math.min(...ys);
      const span = Math.max(...ys) - lo || 1;
      const v0 = -hh + 0.28;
      const v1 = bar - 0.16;
      const uSpan = w - 0.42;
      for (let k = 0; k < steps; k++) {
        accent.push([
          -hw + 0.24 + (k / steps) * uSpan,
          v0 + ((ys[k] - lo) / span) * (v1 - v0),
          -hw + 0.24 + ((k + 1) / steps) * uSpan,
          v0 + ((ys[k + 1] - lo) / span) * (v1 - v0),
        ]);
      }
      break;
    }
    case "terminal": {
      let v = bar - 0.2;
      content.push([-hw + 0.14, v, -hw + 0.2, v]);
      let u = -hw + 0.3;
      for (const len of [0.24, 0.62, 0.42, 0.22]) {
        content.push([u, v, u + len, v]);
        u += len + 0.07;
      }
      v -= 0.17;
      content.push([-hw + 0.14, v, -hw + 1.3, v]);
      v -= 0.17;
      content.push([-hw + 0.14, v, -hw + 0.9, v]);
      const pv = -hh + 0.2;
      content.push(...rect2(-hw + 0.14, pv - 0.05, hw - 0.6, pv + 0.05), [hw - 0.5, pv, hw - 0.2, pv]);
      const fillEnd = -hw + 0.14 + 0.72 * (w - 0.74);
      for (let q = 0; q < 4; q++) accent.push([-hw + 0.16, pv - 0.033 + q * 0.022, fillEnd, pv - 0.033 + q * 0.022]);
      break;
    }
    case "tree": {
      const ind = [0, 1, 1, 2, 2, 1, 0, 1, 2, 2, 1, 0, 1];
      let v = bar - 0.2;
      let i = 0;
      while (v > -hh + 0.12) {
        const u0 = -hw + 0.12 + ind[i % ind.length] * 0.12;
        const target = i === 4 ? accent : content;
        target.push(...rect2(u0, v - 0.03, u0 + 0.06, v + 0.03), [u0 + 0.11, v, Math.min(hw - 0.08, u0 + 0.2 + rand() * 0.45), v]);
        v -= 0.17;
        i++;
      }
      break;
    }
  }
  return { border, content, accent };
}

function lattice(n: number, portrait: boolean): Formation {
  const rand = mulberry32(0x1a77);
  const g = gaussian(rand);
  const p = new Pts(n);
  const border: Seg[] = [];
  const content: Seg[] = [];
  const accent: Seg[] = [];
  for (const pn of portrait ? PANELS_P : PANELS_L) {
    const map = panelMap(pn.c, pn.ry, pn.rx ?? 0);
    const parts = panelParts(pn.kind, pn.w, pn.h, rand);
    border.push(...mapSegs(map, parts.border));
    content.push(...mapSegs(map, parts.content));
    accent.push(...mapSegs(map, parts.accent));
  }
  stroke(p, border, Math.round(n * 0.15), 0, rand, 0.005);
  stroke(p, content, Math.round(n * 0.22), 1, rand, 0.004);
  stroke(p, accent, Math.round(n * 0.05), 4, rand, 0.004);

  // the rack: a lattice of nodes and links behind the windows
  const [nx, ny, nz] = portrait ? [4, 7, 3] : [9, 5, 3];
  const [gx, gy, gz] = portrait ? [1.3, 1.3, 1.7] : [1.65, 1.45, 1.9];
  const center: Vec3 = portrait ? [0, 0, -5.2] : [0, 0.1, -6];
  const node = (i: number, j: number, k: number): Vec3 => [
    center[0] + (i - (nx - 1) / 2) * gx,
    center[1] + (j - (ny - 1) / 2) * gy,
    center[2] + (k - (nz - 1) / 2) * gz,
  ];
  const nodes: Vec3[] = [];
  const edges: Seg[] = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      for (let k = 0; k < nz; k++) {
        nodes.push(node(i, j, k));
        if (i + 1 < nx) edges.push(seg(node(i, j, k), node(i + 1, j, k)));
        if (j + 1 < ny) edges.push(seg(node(i, j, k), node(i, j + 1, k)));
        if (k + 1 < nz) edges.push(seg(node(i, j, k), node(i, j, k + 1)));
      }
    }
  }
  const per = Math.max(1, Math.floor((n * 0.14) / nodes.length));
  for (const c of nodes) for (let q = 0; q < per; q++) p.add(c[0] + g() * 0.03, c[1] + g() * 0.03, c[2] + g() * 0.03, 2);
  stroke(p, edges, Math.round(n * 0.3), 3, rand, 0.006);

  while (p.left > 0) {
    p.add((rand() * 2 - 1) * (portrait ? 4 : 8), (rand() * 2 - 1) * (portrait ? 6 : 4.4), -10 + rand() * 12, 5);
  }
  return finish(p, rand, byX);
}

/* ------------------------------------------------------------------------ */
/* 4. SURFACE: a 160-column height field; the shader animates z = f(x, y)   */
/* ------------------------------------------------------------------------ */
function surface(n: number, portrait: boolean): Formation {
  const rand = mulberry32(0x5a7f);
  const p = new Pts(n);
  const cols = 160;
  const rows = Math.max(8, Math.floor(n / cols));
  const x0 = portrait ? -5.2 : -7.6;
  const z0 = portrait ? 5.5 : 4.5;
  const z1 = portrait ? -10 : -8.5;
  for (let r = 0; r < rows; r++) {
    const z = z0 + (z1 - z0) * (r / (rows - 1));
    for (let c = 0; c < cols; c++) p.add(x0 + -2 * x0 * (c / (cols - 1)), 0, z, 0);
  }
  while (p.left > 0) p.add(x0 + rand() * -2 * x0, 0, z0 + rand() * (z1 - z0), 1);
  return finish(p, rand, byX);
}

/* ------------------------------------------------------------------------ */
/* 5. BLUEPRINT: a website wireframe drawn on tilted drafting paper (ch3)   */
/* ------------------------------------------------------------------------ */
function blueprint(n: number, portrait: boolean): Formation {
  const rand = mulberry32(0xb1e9);
  const p = new Pts(n);
  const outline: Seg2[] = [];
  const content: Seg2[] = [];
  const dims: Seg2[] = [];
  const guides: Seg2[] = [];
  let gridU = 6.2;
  let gridV = 4.2;
  let gridStep = 0.36;

  if (!portrait) {
    // desktop page, 16:10
    const hw = 4.2;
    const hh = 2.625;
    outline.push(...rect2(-hw, -hh, hw, hh), [-hw, 2.3, hw, 2.3]);
    for (let i = 0; i < 3; i++) outline.push(...circle2(-3.98 + i * 0.2, 2.47, 0.055, 8));
    content.push(...rect2(-2.0, 2.39, 2.0, 2.55));
    outline.push(...rect2(-3.9, 1.86, -3.2, 2.08));
    for (let i = 0; i < 4; i++) content.push([1.3 + i * 0.66, 1.97, 1.72 + i * 0.66, 1.97]);
    content.push([-hw, 1.72, hw, 1.72]);
    // hero
    outline.push(...rect2(-3.9, -0.08, 3.9, 1.58));
    content.push(...thick2(-3.6, 1.2, -0.55), ...thick2(-3.6, 0.93, -1.35), [-3.6, 0.64, -1.9, 0.64], [-3.6, 0.52, -2.4, 0.52]);
    outline.push(...rect2(-3.6, 0.1, -2.6, 0.32), ...rect2(0.25, 0.1, 3.6, 1.42));
    content.push(...cross2(0.25, 0.1, 3.6, 1.42));
    // three columns
    for (let c = 0; c < 3; c++) {
      const u0 = -3.9 + c * 2.65;
      const u1 = u0 + 2.45;
      outline.push(...rect2(u0, -1.98, u1, -0.3));
      content.push(...rect2(u0 + 0.15, -0.95, u1 - 0.15, -0.45), ...cross2(u0 + 0.15, -0.95, u1 - 0.15, -0.45));
      [0.85, 0.7, 0.55].forEach((f, i) => content.push([u0 + 0.15, -1.18 - i * 0.2, u0 + 0.15 + (u1 - u0 - 0.3) * f, -1.18 - i * 0.2]));
    }
    // footer
    outline.push([-hw, -2.2, hw, -2.2]);
    content.push([-3.9, -2.42, -2.9, -2.42], [1.9, -2.42, 2.4, -2.42], [2.6, -2.42, 3.1, -2.42], [3.3, -2.42, 3.9, -2.42]);
    // dimensions + extension lines + the 12-column grid
    dims.push(...dimH(-hw, hw, 2.98, 0.4), ...dimV(-hh, hh, 4.58, 0.36), ...dimV(-0.08, 1.58, -4.55, 0.22));
    guides.push([-hw, hh, -hw, 3.1], [hw, hh, hw, 3.1], [hw, hh, 4.7, hh], [hw, -hh, 4.7, -hh]);
    for (let k = 0; k <= 12; k++) {
      const u = -3.9 + (k * 7.8) / 12;
      guides.push(...dashed2(u, -hh + 0.05, u, 1.7, 0.07, 0.11));
    }
  } else {
    // phone page, 1:2
    const hw = 1.65;
    const hh = 3.3;
    gridU = 3.1;
    gridV = 4.9;
    gridStep = 0.3;
    outline.push(...roundRect2(2 * hw, 2 * hh, 0.28), [-hw, 2.95, hw, 2.95]);
    outline.push(...rect2(-1.45, 2.55, -0.85, 2.75));
    content.push([1.05, 2.75, 1.45, 2.75], [1.05, 2.65, 1.45, 2.65], [1.05, 2.55, 1.45, 2.55]);
    content.push(...thick2(-1.45, 2.1, 1.2), ...thick2(-1.45, 1.85, 0.6), [-1.45, 1.6, 0.9, 1.6]);
    outline.push(...rect2(-1.45, 1.15, -0.45, 1.38), ...rect2(-1.45, -0.55, 1.45, 0.95));
    content.push(...cross2(-1.45, -0.55, 1.45, 0.95));
    for (const [v0, v1] of [
      [-1.95, -0.75],
      [-2.95, -2.15],
    ] as const) {
      outline.push(...rect2(-1.45, v0, 1.45, v1));
      content.push([-1.3, v1 - 0.25, 1.0, v1 - 0.25], [-1.3, v1 - 0.45, 0.4, v1 - 0.45]);
    }
    outline.push([-hw, -3.1, hw, -3.1]);
    dims.push(...dimH(-hw, hw, hh + 0.32, 0.3), ...dimV(-hh, hh, -hw - 0.32, 0.36));
    guides.push([-hw, hh, -hw, hh + 0.45], [hw, hh, hw, hh + 0.45]);
    for (let k = 0; k <= 4; k++) {
      const u = -1.45 + (k * 2.9) / 4;
      guides.push(...dashed2(u, -hh + 0.1, u, 2.4, 0.07, 0.11));
    }
  }

  const map = portrait ? planeMap(-0.42, 0.12, 0.02, [0, 0.1, 0]) : planeMap(-0.62, 0.2, -0.04, [0.2, -0.3, 0]);
  const outlineSegs = mapSegs(map, outline);
  stroke(p, outlineSegs, Math.round(n * 0.33), 0, rand, 0.004);
  stroke(p, mapSegs(map, content), Math.round(n * 0.25), 1, rand, 0.004);
  stroke(p, mapSegs(map, dims), Math.round(n * 0.07), 2, rand, 0.004);
  stroke(p, mapSegs(map, guides), Math.round(n * 0.05), 4, rand, 0.004);

  // drafting paper: one particle per grid intersection
  const budget = Math.round(n * 0.12);
  const cols = Math.floor((2 * gridU) / gridStep) + 1;
  const rows = Math.floor((2 * gridV) / gridStep) + 1;
  const stride = Math.max(1, Math.ceil((cols * rows) / budget));
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (idx++ % stride !== 0) continue;
      const q = map(-gridU + c * gridStep, -gridV + r * gridStep);
      p.add(q[0], q[1], q[2], 3);
    }
  }
  // what's left thickens the outlines
  stroke(p, outlineSegs, p.left, 0, rand, 0.007);
  return finish(p, rand, byX);
}

/* ------------------------------------------------------------------------ */
/* 6 + 7. PATHS → DISTRIBUTION: Monte Carlo GBM fan, folding into its        */
/* terminal (lognormal) distribution. Synthetic, illustrative.               */
/* ------------------------------------------------------------------------ */
const GBM = { mu: 0.08, sigma: 0.38 };
/** Longest histogram bar, as a share of the time axis. */
const BAR_MAX = 0.88;

function pathLayout(n: number, portrait: boolean) {
  // fewer, denser paths: each one has to read as a line, not as noise
  const P = n >= 20000 ? 64 : n >= 12000 ? 48 : 32;
  const furnitureMin = Math.max(240, Math.round(n * 0.06));
  const S = Math.floor((n - furnitureMin) / P);
  const K = portrait ? 1.1 : 2.0; // value units per unit of S/S₀
  const frame: PathFrame = {
    origin: portrait ? [-0.5, -3.3, 0] : [-4.7, -0.6, 0],
    tAxis: portrait ? [0, 1, 0] : [1, 0, 0],
    vAxis: portrait ? [1, 0, 0] : [0, 1, 0],
    len: portrait ? 6.6 : 9.4,
    drift: (Math.exp(GBM.mu) - 1) * K,
    minSpread: 0.14,
    pathCount: P,
    steps: S,
  };
  return { P, S, K, frame };
}

export function pathFrameFor(n: number, portrait: boolean): PathFrame {
  return pathLayout(n, portrait).frame;
}

function pathsAndDistribution(n: number, portrait: boolean): { paths: Formation; dist: Formation } {
  const rand = mulberry32(0x9b11);
  const g = gaussian(rand);
  const { P, S, K, frame } = pathLayout(n, portrait);
  const { origin: O, tAxis: T, vAxis: V, len: LEN } = frame;
  const m = GBM.mu - 0.5 * GBM.sigma * GBM.sigma;
  const FINE = 160;

  const at = (out: Pts, t: number, v: number, z: number, tag: number) =>
    out.add(O[0] + T[0] * t * LEN + V[0] * v, O[1] + T[1] * t * LEN + V[1] * v, O[2] + z, tag);
  const chartSeg = (t0: number, v0: number, t1: number, v1: number): Seg => [
    O[0] + T[0] * t0 * LEN + V[0] * v0,
    O[1] + T[1] * t0 * LEN + V[1] * v0,
    O[2],
    O[0] + T[0] * t1 * LEN + V[0] * v1,
    O[1] + T[1] * t1 * LEN + V[1] * v1,
    O[2],
  ];

  // Brownian bridges to stratified terminal draws: random-looking paths whose
  // terminal histogram is a clean lognormal.
  const vals = new Float32Array(P * (FINE + 1));
  const zs = new Float32Array(P);
  const W = new Float32Array(FINE + 1);
  let vMin = Infinity;
  let vMax = -Infinity;
  for (let j = 0; j < P; j++) {
    const Z = invNorm((j + 0.5) / P);
    let w = 0;
    W[0] = 0;
    for (let k = 1; k <= FINE; k++) {
      w += g() * Math.sqrt(1 / FINE);
      W[k] = w;
    }
    const wEnd = W[FINE];
    for (let k = 0; k <= FINE; k++) {
      const t = k / FINE;
      const v = (Math.exp(m * t + GBM.sigma * (W[k] - t * wEnd + t * Z)) - 1) * K;
      vals[j * (FINE + 1) + k] = v;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
    // nearly coplanar: depth would smear the fan's origin on screen
    zs[j] = clamp(g() * 0.3, -0.75, 0.75);
  }

  const paths = new Pts(n);
  for (let j = 0; j < P; j++) {
    for (let k = 0; k < S; k++) {
      const t = clamp((k + 0.5 + (rand() - 0.5) * 0.7) / S, 0, 1);
      const f = t * FINE;
      const i0 = Math.floor(f);
      const i1 = Math.min(FINE, i0 + 1);
      const fr = f - i0;
      const v = vals[j * (FINE + 1) + i0] * (1 - fr) + vals[j * (FINE + 1) + i1] * fr;
      at(paths, t, v + g() * 0.004, zs[j] + g() * 0.004, j);
    }
  }

  // chart furniture: time axis → envelope, value axis → value axis, S₀ ref → mean marker
  const furn = n - P * S;
  const nTime = Math.round(furn * 0.4);
  const nVal = Math.round(furn * 0.25);
  const nRef = furn - nTime - nVal;
  const vAxis = vMin - 0.3;
  const timeAxis: Seg[] = [chartSeg(0, vAxis, 1, vAxis)];
  for (let k = 0; k <= 10; k++) timeAxis.push(chartSeg(k / 10, vAxis, k / 10, vAxis - 0.09));
  const valueAxis: Seg[] = [chartSeg(-0.02, vAxis, -0.02, vMax + 0.1)];
  for (const q of [0.5, 1, 1.5, 2, 2.5, 3]) {
    const v = (q - 1) * K;
    if (v > vAxis && v < vMax + 0.1) valueAxis.push(chartSeg(-0.02, v, -0.02 - 0.1 / LEN, v));
  }
  const ref: Seg[] = [];
  for (let t = 0; t < 1; t += 0.022) ref.push(chartSeg(t, 0, Math.min(1, t + 0.011), 0));
  stroke(paths, timeAxis, nTime, -1, rand, 0.004);
  stroke(paths, valueAxis, nVal, -2, rand, 0.004);
  stroke(paths, ref, nRef, -4, rand, 0.003);

  // distribution: bins over the terminal value; every path flattens into a
  // row of its bin, so the bar length is literally the number of futures.
  const B = P >= 60 ? 16 : P >= 44 ? 14 : 12;
  const tv0 = vals[FINE];
  const tv1 = vals[(P - 1) * (FINE + 1) + FINE];
  const bw = (tv1 - tv0) / B || 1;
  const binOf = (v: number) => clamp(Math.floor((v - tv0) / bw), 0, B - 1);
  const counts = new Array(B).fill(0) as number[];
  for (let j = 0; j < P; j++) counts[binOf(vals[j * (FINE + 1) + FINE])]++;
  const maxC = Math.max(1, ...counts);
  const seen = new Array(B).fill(0) as number[];
  const dist = new Pts(n);
  for (let j = 0; j < P; j++) {
    const b = binOf(vals[j * (FINE + 1) + FINE]);
    const c = counts[b];
    const q = seen[b]++;
    const vRow = tv0 + (b + 0.1 + (0.8 * (q + 0.5)) / c) * bw;
    const L = (BAR_MAX * c) / maxC;
    for (let k = 0; k < S; k++) {
      const t = ((k + 0.5 + (rand() - 0.5) * 0.6) / S) * L;
      at(dist, t, vRow + g() * 0.003, zs[j] * 0.6 + g() * 0.004, j);
    }
  }
  // envelope: the expected count per bin (lognormal pdf), scaled like the bars
  const pdfV = (v: number) => {
    const x = 1 + v / K;
    if (x <= 0) return 0;
    const lx = Math.log(x) - m;
    return Math.exp(-(lx * lx) / (2 * GBM.sigma * GBM.sigma)) / (x * GBM.sigma * Math.sqrt(2 * Math.PI)) / K;
  };
  const env: Seg[] = [];
  const envAt = (v: number) => clamp((BAR_MAX * P * pdfV(v) * bw) / maxC, 0, 1);
  for (let i = 0; i < 120; i++) {
    const va = tv0 + ((tv1 - tv0) * i) / 120;
    const vb = tv0 + ((tv1 - tv0) * (i + 1)) / 120;
    env.push(chartSeg(envAt(va), va, envAt(vb), vb));
  }
  const mean = (Math.exp(GBM.mu) - 1) * K;
  const meanMarker: Seg[] = [];
  for (let t = 0; t < BAR_MAX; t += 0.022) meanMarker.push(chartSeg(t, mean, Math.min(BAR_MAX, t + 0.011), mean));
  stroke(dist, env, nTime, -3, rand, 0.004);
  stroke(dist, valueAxis, nVal, -2, rand, 0.004);
  stroke(dist, meanMarker, nRef, -5, rand, 0.003);

  return { paths: finish(paths, rand, null), dist: finish(dist, rand, null) };
}

/* ------------------------------------------------------------------------ */
/* 8. CONSTELLATION: five anchors on a slow arc over a calm field (ch4)     */
/* ------------------------------------------------------------------------ */
function constellation(n: number, portrait: boolean): Formation {
  const rand = mulberry32(0xc0de5);
  const g = gaussian(rand);
  const p = new Pts(n);
  const anchors: Vec3[] = portrait
    ? [
        [-0.75, 2.9, -0.4],
        [0.7, 1.5, -1.5],
        [-0.55, 0.05, -0.3],
        [0.75, -1.45, -1.4],
        [-0.6, -2.85, -0.2],
      ]
    : // a slow arc through the upper half (the metric owns the lower left)
      [
        [-4.0, 0.55, -0.5],
        [-2.0, 1.55, -1.7],
        [0.05, 2.0, -0.35],
        [2.05, 1.7, -1.55],
        [4.0, 0.75, -0.25],
      ];
  const per = Math.round(n * 0.084);
  anchors.forEach((a, i) => {
    const tag = i + 1;
    const nCore = Math.round(per * 0.28);
    const nHalo = Math.round(per * 0.34);
    const nRing = per - nCore - nHalo;
    for (let k = 0; k < nCore; k++) p.add(a[0] + g() * 0.05, a[1] + g() * 0.05, a[2] + g() * 0.05, tag);
    for (let k = 0; k < nHalo; k++) p.add(a[0] + g() * 0.3, a[1] + g() * 0.22, a[2] + g() * 0.3, tag);
    // a thin tilted ring around each anchor
    const nx = g();
    const ny = g();
    const nz = g();
    const nl = Math.hypot(nx, ny, nz) || 1;
    const N: Vec3 = [nx / nl, ny / nl, nz / nl];
    const helper: Vec3 = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1: Vec3 = [N[1] * helper[2] - N[2] * helper[1], N[2] * helper[0] - N[0] * helper[2], N[0] * helper[1] - N[1] * helper[0]];
    const l1 = Math.hypot(...e1) || 1;
    e1[0] /= l1;
    e1[1] /= l1;
    e1[2] /= l1;
    const e2: Vec3 = [N[1] * e1[2] - N[2] * e1[1], N[2] * e1[0] - N[0] * e1[2], N[0] * e1[1] - N[1] * e1[0]];
    for (let k = 0; k < nRing; k++) {
      const th = rand() * Math.PI * 2;
      const R = 0.58 + g() * 0.012;
      p.add(
        a[0] + R * (Math.cos(th) * e1[0] + Math.sin(th) * e2[0]),
        a[1] + R * (Math.cos(th) * e1[1] + Math.sin(th) * e2[1]),
        a[2] + R * (Math.cos(th) * e1[2] + Math.sin(th) * e2[2]),
        tag,
      );
    }
  });
  // chart lines between consecutive anchors: gently bowed, dashed, stopping short
  const lines: Seg[] = [];
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    const ctrl: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.28, (a[2] + b[2]) / 2 + 0.3];
    const bez = (t: number): Vec3 => [
      (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * ctrl[0] + t * t * b[0],
      (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * ctrl[1] + t * t * b[1],
      (1 - t) * (1 - t) * a[2] + 2 * (1 - t) * t * ctrl[2] + t * t * b[2],
    ];
    for (let k = 0; k < 28; k++) {
      const t0 = 0.17 + (k / 28) * 0.66;
      lines.push(seg(bez(t0), bez(t0 + 0.012)));
    }
  }
  stroke(p, lines, Math.round(n * 0.06), 6, rand, 0.004);
  // the calm field
  const ux = portrait ? 6 : 13;
  const uy = portrait ? 9 : 7.5;
  while (p.left > 0) p.add((rand() * 2 - 1) * ux, (rand() * 2 - 1) * uy, -20 + 23 * Math.pow(rand(), 0.7), 0);
  return finish(p, rand, byY);
}

/* ------------------------------------------------------------------------ */
/* 9. NETWORK: a galaxy inside a geodesic shell, expanding (ch5)            */
/* Stored untilted (disk in xz); the shader rotates, expands and tilts.      */
/* ------------------------------------------------------------------------ */
function network(n: number, portrait: boolean): Formation {
  const rand = mulberry32(0x7e7);
  const g = gaussian(rand);
  const p = new Pts(n);
  const sc = portrait ? 0.78 : 1;
  const R = 3.0 * sc;
  const nArms = Math.round(n * 0.47);
  const nBulge = Math.round(n * 0.07);
  const nNodes = Math.round(n * 0.15);
  const nEdges = Math.round(n * 0.15);

  // three logarithmic arms, tight enough to read as a spiral
  for (let i = 0; i < nArms; i++) {
    const arm = i % 3;
    const u = Math.pow(rand(), 0.8);
    const rho = Math.abs((0.3 + 4.2 * u) * sc + g() * (0.03 + 0.05 * u) * sc);
    const th = (arm * 2 * Math.PI) / 3 + 2.3 * Math.log(1 + 1.4 * rho) + g() * (0.06 + 0.06 / (0.4 + rho));
    p.add(Math.cos(th) * rho, g() * (0.03 + 0.01 * rho), Math.sin(th) * rho, 0);
  }
  for (let i = 0; i < nBulge; i++) p.add(g() * 0.36 * sc, g() * 0.18 * sc, g() * 0.36 * sc, 1);

  // geodesic shell: Fibonacci nodes + great-circle links to nearest neighbours
  const M = n >= 20000 ? 120 : 90;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const nodes: Vec3[] = [];
  for (let i = 0; i < M; i++) {
    const y = 1 - (2 * (i + 0.5)) / M;
    const r = Math.sqrt(1 - y * y);
    nodes.push([Math.cos(i * golden) * r, y, Math.sin(i * golden) * r]);
  }
  const perNode = Math.max(1, Math.floor(nNodes / M));
  for (const q of nodes) for (let k = 0; k < perNode; k++) p.add(q[0] * R + g() * 0.03, q[1] * R + g() * 0.03, q[2] * R + g() * 0.03, 2);
  const links = new Set<string>();
  const edgeSegs: Seg[] = [];
  for (let i = 0; i < M; i++) {
    const near = nodes
      .map((q, j) => ({ j, d: j === i ? Infinity : (q[0] - nodes[i][0]) ** 2 + (q[1] - nodes[i][1]) ** 2 + (q[2] - nodes[i][2]) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    for (const { j } of near) {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (links.has(key)) continue;
      links.add(key);
      const a = nodes[i];
      const b = nodes[j];
      let prev: Vec3 = [a[0] * R, a[1] * R, a[2] * R];
      for (let s = 1; s <= 6; s++) {
        const t = s / 6;
        const x = a[0] * (1 - t) + b[0] * t;
        const y = a[1] * (1 - t) + b[1] * t;
        const z = a[2] * (1 - t) + b[2] * t;
        const l = Math.hypot(x, y, z) || 1;
        const cur: Vec3 = [(x / l) * R, (y / l) * R, (z / l) * R];
        edgeSegs.push(seg(prev, cur));
        prev = cur;
      }
    }
  }
  stroke(p, edgeSegs, nEdges, 3, rand, 0.005);

  // outflow: the dust the expansion carries outward (recycled in the shader)
  while (p.left > 0) {
    const x = g();
    const y = g() * 0.6;
    const z = g();
    const l = Math.hypot(x, y, z) || 1;
    const r = (0.6 + 6 * Math.pow(rand(), 0.8)) * sc;
    p.add((x / l) * r, (y / l) * r, (z / l) * r, 4);
  }
  const ct = Math.cos(NET_TILT);
  const st = Math.sin(NET_TILT);
  return finish(p, rand, (_x, y, z) => ct * y - st * z);
}

/* ------------------------------------------------------------------------ */
/* Store: builds formations lazily (or on idle) and caches them             */
/* ------------------------------------------------------------------------ */
export class FormationStore {
  readonly n: number;
  readonly portrait: boolean;
  readonly pathFrame: PathFrame;
  private readonly cache: (Formation | undefined)[] = [];

  constructor(n: number, portrait: boolean) {
    this.n = n;
    this.portrait = portrait;
    this.pathFrame = pathFrameFor(n, portrait);
  }

  get(k: number): Formation {
    if (!this.cache[k]) this.build(k);
    return this.cache[k] as Formation;
  }

  /** Forget a formation so its next use rebuilds it (the title, once the webfont is in). */
  drop(k: number) {
    this.cache[k] = undefined;
  }

  /** Builds the next missing formation. Returns false when all are ready. */
  buildNext(): boolean {
    for (let k = 0; k < FORMATION_COUNT; k++) {
      if (!this.cache[k]) {
        this.build(k);
        return true;
      }
    }
    return false;
  }

  private build(k: number) {
    const { n, portrait } = this;
    switch (k) {
      case F.dust:
        this.cache[k] = dust(n, portrait);
        break;
      case F.title:
        this.cache[k] = title(n, portrait);
        break;
      case F.screen:
        this.cache[k] = screen(n);
        break;
      case F.lattice:
        this.cache[k] = lattice(n, portrait);
        break;
      case F.surface:
        this.cache[k] = surface(n, portrait);
        break;
      case F.blueprint:
        this.cache[k] = blueprint(n, portrait);
        break;
      case F.paths:
      case F.distribution: {
        const r = pathsAndDistribution(n, portrait);
        this.cache[F.paths] = r.paths;
        this.cache[F.distribution] = r.dist;
        break;
      }
      case F.constellation:
        this.cache[k] = constellation(n, portrait);
        break;
      default:
        this.cache[k] = network(n, portrait);
    }
  }
}

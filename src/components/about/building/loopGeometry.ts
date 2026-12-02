/**
 * Geometry of FIG. 3.2: the pipeline that closes into a loop.
 *
 * Nothing here is hand-placed. The figure is ONE curve of six nodes, described
 * by how much of it has been wound up:
 *
 *   inlet ───── joint ═════ contact ◜ wound part ─▸ open end
 *   node 0      node 1      still straight │ on the coil
 *
 * `wind` 0 is Starscale's line (Brief → Ship, an arrow after the last step).
 * As it grows, the open end lifts and coils back over the line: the contact
 * point travels toward the joint, the coil tightens to the ring's radius, and
 * every node it reaches leaves the line on a curved path. At `wind` 1 the
 * coil sits on the joint (Strategy) with the inlet (Market data) as a tangent:
 * a loop with a way in. `born` grows the open end into the sixth node
 * (Learning); `close` draws the edge that makes it a system, Learning →
 * Strategy, the same feedback edge FIG. 3.3 draws.
 *
 * `carry` 0 → 1 brings the line in from wherever it starts (the pipeline row
 * of FIG. 3.1 when that is on screen, otherwise folded into its first node).
 * `zoom` is the way out: everything scales about the ring's centre while that
 * centre travels to the middle of the frame, so the camera goes THROUGH the
 * loop. Coordinates are scaled, strokes and markers are not: 1px stays 1px.
 *
 * Pure functions, plain numbers, no DOM: `solve` runs only when the scroll
 * (or the packet clock) moves, for six nodes.
 */

const TAU = Math.PI * 2;
/** nodes on the loop itself (Strategy … Learning); the inlet stays outside it */
const RING = 5;
/** angle between neighbours on the loop */
export const STEP = TAU / RING;
/** the open end before the sixth node exists: an arrow stub, as a share of one edge */
const STUB = 0.4;
/** how far the camera travels through the loop */
const ZOOM = 9;
const ARROW_L = 7;
const ARROW_W = 4;

/** Geist Mono: 0.6em advance; `mono-label`: 11px, +0.08em tracking, 0.3em scrim padding */
export const labelWidth = (chars: number) => chars * 11 * 0.68 + 11 * 0.6;

export type Carry = { x0: number; d: number; y: number };

export type Layout = {
  /** the line: first node, spacing, baseline (stage px) */
  x0: number;
  d: number;
  y: number;
  /** the loop: where the inlet meets it (= the ring's centre x), its radius */
  cx: number;
  r: number;
  /** where the inlet starts once the loop has formed */
  inX: number;
  /** how much wider than the ring the coil starts (it tightens as it winds) */
  open: number;
  /** how late the joint starts to travel (exponent on the bend) */
  lag: number;
  /** node marker size */
  ns: number;
  /** where the fly-through is headed (the middle of the viewport, in stage px) */
  fx: number;
  fy: number;
  /** where the line comes from */
  carry: Carry;
};

export type Film = { carry: number; wind: number; born: number; close: number; zoom: number };

export type Pose = {
  /** node centres; 5 is the open end, then Learning */
  x: number[];
  y: number[];
  /** which way each node's label hangs (unit vector: straight down on the line, outward on the loop) */
  ux: number[];
  uy: number[];
  /** the pipeline / the loop */
  line: string;
  /** the same line between its first and last step (FIG. 3.1's violet rail) */
  rail: string;
  /** the arrow after the last step */
  arrow: string;
  /** the closing edge, with its arrowhead */
  fb: string;
  /** the coil after the zoom: centre and radius (packets ride it) */
  ox: number;
  oy: number;
  rho: number;
  /** zoom factor */
  k: number;
};

export const makePose = (): Pose => ({
  x: [0, 0, 0, 0, 0, 0],
  y: [0, 0, 0, 0, 0, 0],
  ux: [0, 0, 0, 0, 0, 0],
  uy: [1, 1, 1, 1, 1, 1],
  line: "",
  rail: "",
  arrow: "",
  fb: "",
  ox: 0,
  oy: 0,
  rho: 1,
  k: 1,
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const n2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The pinned scene: the stage is the page's 12-column frame, full height.
 * The line runs the whole frame; the ring takes the right-hand columns, sized
 * by the viewport's height. `room` is what its labels need: `far` to the right
 * of the ring, `near` to its upper left, where the longest name hangs, and
 * `text`, the right edge of the statement that name must stay clear of.
 */
export function sceneLayout(
  w: number,
  h: number,
  room: { far: number; near: number; text: number },
  fx: number,
  carry: Carry | null,
): Layout {
  const ns = 10;
  const x0 = ns / 2 + 0.5;
  // the arrow stops a few px inside the frame: the coil's first swing stays off the HUD rail
  const d = Math.floor((w - 10 - x0) / (4 + STUB));
  const y = Math.round(h * 0.715) + 0.5;
  const pad = ns + 6;
  const r = Math.max(
    48,
    Math.min(
      h * 0.235,
      w * 0.165,
      // statement | 24px | long label | ring | far label, all inside the frame
      (w - room.far - pad - room.near - pad - 24 - room.text) / (Math.sin(STEP) + Math.sin(STEP / 2)),
    ),
  );
  const cx = Math.min(w * 0.735, w - room.far - pad - Math.sin(STEP) * r);
  return { x0, d, y, cx, r, inX: x0, open: 1.15, lag: 2, ns, fx, fy: h / 2, carry: carry ?? { x0, d: 0, y } };
}

/**
 * The in-flow figure: the same construction inside its own box. `top` and
 * `bottom` are the room kept for labels above the ring and under the line.
 */
export function boxLayout(w: number, h: number, labelRoom: number, top: number, bottom: number): Layout {
  const ns = 10;
  const x0 = ns / 2 + 0.5;
  const d = Math.floor((w - 1 - x0) / (4 + STUB));
  const y = Math.round(h - bottom) + 0.5;
  // the ring keeps a fifth of the width clear on the inlet's side
  const r = Math.max(24, Math.min((y - top) / 2, w * 0.32, (w * 0.8 - labelRoom - ns - 6) / (1 + Math.sin(STEP))));
  const cx = w - labelRoom - ns - 6 - Math.sin(STEP) * r;
  // a narrow box has no room to swing a wide coil: it starts tighter and the joint waits longer
  return { x0, d, y, cx, r, inX: x0, open: 0.35, lag: 3, ns, fx: w / 2, fy: h / 2, carry: { x0, d, y } };
}

export function solve(L: Layout, f: Film, out: Pose): Pose {
  const c = f.carry;
  const b = f.wind;

  // the line, wherever it currently comes from
  const x0 = mix(L.carry.x0, L.x0, c);
  const d0 = mix(L.carry.d, L.d, c);
  const yl = mix(L.carry.y, L.y, c);

  // What is still on the line keeps the line's spacing. What is on the coil is
  // geared toward the ring's: one edge of the line becomes one fifth of the ring.
  const gear = d0 > 0 ? mix(1, (L.r * STEP) / d0, b ** (L.lag - 1)) : 1;
  const stub = d0 * mix(STUB * c, 1, f.born);
  // the joint only starts to travel once the end has lifted: at first the open
  // end curls straight up instead of being pushed off the frame
  const slide = b ** L.lag;
  const joint = mix(x0 + d0, L.cx, slide);
  const inlet = mix(x0, L.inX, slide);
  const total = 3 * d0 + stub;
  /** length past the joint that is still straight */
  const sigma = (1 - b) * total;
  const rho = L.r * (1 + L.open * (1 - b) * (1 - b));

  // the camera: scale about the ring's centre while it travels to the middle of the frame
  const z = f.zoom;
  const k = z > 0 ? Math.exp(Math.log(ZOOM) * z) : 1;
  const cX = L.cx;
  const cY = L.y - L.r;
  const pan = z > 0 ? 1 - (1 - Math.min(1, z * 1.5)) ** 2 : 0;
  const fX = mix(cX, L.fx, pan);
  const fY = mix(cY, L.fy, pan);
  const X = (x: number) => fX + (x - cX) * k;
  const Y = (y: number) => fY + (y - cY) * k;

  const { x, y, ux, uy } = out;
  x[0] = X(inlet);
  y[0] = Y(yl);
  ux[0] = 0;
  uy[0] = 1;

  const contactX = joint + sigma;
  const R = rho * k;
  let line = `M${n2(x[0])} ${n2(y[0])}`;
  let turned = false;
  let tipA = 0;
  for (let i = 1; i <= 5; i++) {
    const s = i < 5 ? (i - 1) * d0 : total;
    if (s <= sigma) {
      x[i] = X(joint + s);
      y[i] = Y(yl);
      ux[i] = 0;
      uy[i] = 1;
      line += `L${n2(x[i])} ${n2(y[i])}`;
      continue;
    }
    if (!turned) {
      turned = true;
      line += `L${n2(X(contactX))} ${n2(Y(yl))}`;
    }
    const a = ((s - sigma) * gear) / rho;
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    x[i] = X(contactX + rho * sin);
    y[i] = Y(yl - rho * (1 - cos));
    ux[i] = sin;
    uy[i] = cos;
    line += `A${n2(R)} ${n2(R)} 0 0 0 ${n2(x[i])} ${n2(y[i])}`;
    if (i === 5) tipA = a;
  }
  out.line = line;
  out.rail = b > 0 ? "" : `M${n2(x[0])} ${n2(y[0])}L${n2(x[4])} ${n2(y[4])}`;

  // the arrow after the last step: heading (cos a, -sin a), screen y down
  const hx = Math.cos(tipA);
  const hy = -Math.sin(tipA);
  const bx = x[5] - hx * ARROW_L;
  const by = y[5] - hy * ARROW_L;
  out.arrow =
    stub > 0.5
      ? `M${n2(bx - hy * ARROW_W)} ${n2(by + hx * ARROW_W)}L${n2(x[5])} ${n2(y[5])}L${n2(bx + hy * ARROW_W)} ${n2(by - hx * ARROW_W)}`
      : "";

  // the coil, as the packets see it
  out.ox = X(contactX);
  out.oy = Y(yl - rho);
  out.rho = R;
  out.k = k;

  // the closing edge: from the sixth node round to the joint, stopping short of its marker
  if (f.close > 0) {
    const stop = TAU - (L.ns / 2 + 6) / rho;
    const a = tipA + f.close * Math.max(0, stop - tipA);
    const ex = out.ox + R * Math.sin(a);
    const ey = out.oy + R * Math.cos(a);
    const dx = Math.cos(a);
    const dy = -Math.sin(a);
    const qx = ex - dx * ARROW_L;
    const qy = ey - dy * ARROW_L;
    out.fb =
      `M${n2(x[5])} ${n2(y[5])}A${n2(R)} ${n2(R)} 0 0 0 ${n2(ex)} ${n2(ey)}` +
      `M${n2(qx - dy * ARROW_W)} ${n2(qy + dx * ARROW_W)}L${n2(ex)} ${n2(ey)}L${n2(qx + dy * ARROW_W)} ${n2(qy - dx * ARROW_W)}`;
  } else out.fb = "";

  return out;
}

/** A point on the loop at angle `a` (0 = the joint, counter-clockwise on screen). */
export const loopX = (p: Pose, a: number) => p.ox + p.rho * Math.sin(a);
export const loopY = (p: Pose, a: number) => p.oy + p.rho * Math.cos(a);

/**
 * Where a label's box sits relative to its anchor, as CSS translate percentages
 * of the label's own size: centred under a node on the line, wholly outside the
 * ring on the loop (so no label ever lies across the stroke it names).
 */
export const labelShift = (u: number) => (Math.min(1, Math.max(0, (u * 2.2 + 1) / 2)) - 1) * 100;

/**
 * A label decoding from one name to the next: `to` is revealed left to right
 * behind a short front of glyphs. Deterministic in `p`, so it scrubs both ways
 * and holds still when the scroll does.
 */
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ/<>_-+";
const DIGITS = "0123456789";
export function decode(from: string, to: string, p: number): string {
  if (p <= 0) return from;
  if (p >= 1) return to;
  const len = Math.round(mix(from.length, to.length, p));
  const shown = Math.floor(p * (to.length + 3)) - 3;
  const step = Math.floor(p * 24);
  let s = "";
  for (let i = 0; i < len; i++) {
    if (i < shown) s += to[i] ?? "";
    else if (i < shown + 3) {
      const ch = to[i] ?? from[i] ?? " ";
      const pool = ch >= "0" && ch <= "9" ? DIGITS : GLYPHS;
      s += ch === " " ? " " : pool[(i * 7 + step * 13 + from.length) % pool.length];
    } else s += from[i] ?? " ";
  }
  return s;
}

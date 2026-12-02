/**
 * Skill-graph layout (FIG. 2). Pure module: no DOM, no React, no "@/" imports
 * (a headless tuning script runs it too). Coordinates are CSS px of the
 * drawing area.
 *
 * Pipeline, all seeded and deterministic:
 *   1. d3-force settle: links, many-body, collide, a weak per-category anchor
 *      (LANG top-left, WEB bottom-left, CS top-right, MATH bottom-right) and a
 *      rectangle force that keeps node+label footprints apart.
 *   2. Fit: scale about the centroid so the drawing fills the frame.
 *   3. Lattice: snap every node onto the figure's dot grid, then hill-climb on
 *      the grid to remove edge crossings, nodes grazing edges they are not
 *      part of, and incident edges leaving a node at nearly the same angle.
 *      Rows and columns align, horizontals are exact: it reads engineered,
 *      not like a default force-directed demo.
 *   4. Labels: 8 candidate positions per node, chosen to avoid nodes, other
 *      labels (and phrase-like adjacency) and edges.
 *   5. Re-target the forces to that composition (link rest lengths = drawn
 *      lengths, a weak home spring per node), so a drag reheats a system whose
 *      equilibrium IS the picture: neighbours follow, the rest barely moves.
 *
 * `layoutTask` is a generator that yields between slices (~1–4ms each) so the
 * caller can spread the work over idle time; `createLayout` runs it in one go.
 * The simulation never runs its own timer: the caller advances it with
 * `step()` on the shared gsap.ticker.
 */
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type ForceLink,
  type ForceX,
  type ForceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";

/**
 * Label position relative to the node:
 * 0 right · 1 left · 2 top · 3 bottom · 4 top-right · 5 top-left ·
 * 6 bottom-right · 7 bottom-left
 */
export type Side = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
const SIDES: Side[] = [0, 1, 2, 3, 4, 5, 6, 7];
/** preference order: right reads best, then left, then diagonals, then above/below */
const SIDE_COST: Record<Side, number> = { 0: 0, 1: 3, 2: 9, 3: 9, 4: 6, 5: 8, 6: 6, 7: 8 };

export type LayoutInput = {
  ids: string[];
  /** category index per node (0..3), used for the weak cluster anchors */
  groups: number[];
  /** label width in px per node (single line) */
  labelW: number[];
  /** undirected edges as index pairs */
  edges: [number, number][];
};

export type LayoutBox = {
  w: number;
  h: number;
  pad: { t: number; r: number; b: number; l: number };
  /** phone-sized figure: tighter distances */
  compact: boolean;
  /** lattice pitch the nodes snap to (0 = organic, no snapping) */
  pitch: number;
};

/** Footprint extents relative to the node centre (glyph ∪ label). */
type Ext = { l: number; r: number; t: number; b: number };

export type LayoutNode = SimulationNodeDatum & {
  i: number;
  id: string;
  group: number;
  lw: number;
  side: Side;
  ext: Ext;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** home position (the composition, or where a drag left it) */
  hx: number;
  hy: number;
};

type LayoutLink = SimulationLinkDatum<LayoutNode> & { rest: number };

export type Rect = { l: number; t: number; r: number; b: number };
export type Point = { x: number; y: number };

/* ---------------- geometry shared with the renderer ---------------- */

/** half-size of a node's glyph box (collision + hit-testing) */
export const NODE_R = 5;
/** gap between node centre and the near edge of a side label */
export const LABEL_GAP = 10;
/** label line box height */
export const LABEL_H = 14;
/** vertical offset of top / bottom labels from the node centre */
export const LABEL_DY = 10;
/** diagonal labels: horizontal inset from the node centre, vertical clearance */
const DIAG_DX = 4;
const DIAG_DY = 6;

export function labelRect(x: number, y: number, lw: number, side: Side): Rect {
  switch (side) {
    case 0:
      return { l: x + LABEL_GAP, r: x + LABEL_GAP + lw, t: y - LABEL_H / 2, b: y + LABEL_H / 2 };
    case 1:
      return { l: x - LABEL_GAP - lw, r: x - LABEL_GAP, t: y - LABEL_H / 2, b: y + LABEL_H / 2 };
    case 2:
      return { l: x - lw / 2, r: x + lw / 2, t: y - LABEL_DY - LABEL_H, b: y - LABEL_DY };
    case 3:
      return { l: x - lw / 2, r: x + lw / 2, t: y + LABEL_DY, b: y + LABEL_DY + LABEL_H };
    case 4:
      return { l: x + DIAG_DX, r: x + DIAG_DX + lw, t: y - DIAG_DY - LABEL_H, b: y - DIAG_DY };
    case 5:
      return { l: x - DIAG_DX - lw, r: x - DIAG_DX, t: y - DIAG_DY - LABEL_H, b: y - DIAG_DY };
    case 6:
      return { l: x + DIAG_DX, r: x + DIAG_DX + lw, t: y + DIAG_DY, b: y + DIAG_DY + LABEL_H };
    default:
      return { l: x - DIAG_DX - lw, r: x - DIAG_DX, t: y + DIAG_DY, b: y + DIAG_DY + LABEL_H };
  }
}

/**
 * Where to draw a label in node-local coordinates: the text anchor point
 * (vertical centre of the label box) and the SVG text-anchor.
 */
export function labelAnchor(side: Side, lw: number): { x: number; y: number; anchor: "start" | "end" | "middle" } {
  const r = labelRect(0, 0, lw, side);
  const y = (r.t + r.b) / 2;
  if (side === 2 || side === 3) return { x: 0, y, anchor: "middle" };
  if (side === 1 || side === 5 || side === 7) return { x: r.r, y, anchor: "end" };
  return { x: r.l, y, anchor: "start" };
}

function extFor(lw: number, side: Side): Ext {
  const lr = labelRect(0, 0, lw, side);
  return { l: Math.min(-NODE_R, lr.l), r: Math.max(NODE_R, lr.r), t: Math.min(-NODE_R, lr.t), b: Math.max(NODE_R, lr.b) };
}

function setSide(n: LayoutNode, side: Side) {
  n.side = side;
  n.ext = extFor(n.lw, side);
}

/** node glyph ∪ label: the footprint a node occupies */
export function footprint(n: LayoutNode, x = n.x, y = n.y): Rect {
  return { l: x + n.ext.l, r: x + n.ext.r, t: y + n.ext.t, b: y + n.ext.b };
}

/** The drawing box minus padding. */
export function innerRect(box: LayoutBox): Rect {
  return { l: box.pad.l, t: box.pad.t, r: box.w - box.pad.r, b: box.h - box.pad.b };
}

/**
 * Lattice origin: centred in the drawing area, on half pixels so 1px
 * hairlines between lattice points render crisp at any DPR.
 */
export function gridOrigin(box: { w: number; h: number }, pitch: number): Point {
  return { x: Math.floor((box.w % pitch) / 2) + 0.5, y: Math.floor((box.h % pitch) / 2) + 0.5 };
}

const overlapArea = (a: Rect, b: Rect) => {
  const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return ox > 0 && oy > 0 ? ox * oy : 0;
};

/** Liang–Barsky: does segment p0→p1 cross rect r? */
function segmentHitsRect(x0: number, y0: number, x1: number, y1: number, r: Rect): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - r.l, r.r - x0, y0 - r.t, r.b - y0];
  for (let k = 0; k < 4; k++) {
    if (p[k] === 0) {
      if (q[k] < 0) return false;
    } else {
      const t = q[k] / p[k];
      if (p[k] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

/** distance from point p to segment a→b */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segmentsCross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
) {
  const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = o(cx, cy, dx, dy, ax, ay);
  const d2 = o(cx, cy, dx, dy, bx, by);
  const d3 = o(ax, ay, bx, by, cx, cy);
  const d4 = o(ax, ay, bx, by, dx, dy);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/* ---------------- seeded PRNG ---------------- */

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

/* ---------------- forces + box ---------------- */

/**
 * Rectangle separation for node+label footprints (d3's collide only knows
 * circles). Pushes overlapping pairs apart along the axis of least overlap.
 * A pinned (dragged) node pushes but is not pushed.
 */
function forceFootprints(strength: number, air: number) {
  let nodes: LayoutNode[] = [];
  const force = (alpha: number) => {
    const k = strength * Math.max(alpha, 0.05);
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const ax = a.x + a.vx;
      const ay = a.y + a.vy;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const bx = b.x + b.vx;
        const by = b.y + b.vy;
        const ox = Math.min(ax + a.ext.r, bx + b.ext.r) - Math.max(ax + a.ext.l, bx + b.ext.l) + air;
        if (ox <= 0) continue;
        const oy = Math.min(ay + a.ext.b, by + b.ext.b) - Math.max(ay + a.ext.t, by + b.ext.t) + air;
        if (oy <= 0) continue;
        const pa = a.fx != null;
        const pb = b.fx != null;
        const wa = pa ? 0 : pb ? 1 : 0.5;
        const wb = pb ? 0 : pa ? 1 : 0.5;
        if (ox < oy) {
          const dir = ax + (a.ext.l + a.ext.r) / 2 < bx + (b.ext.l + b.ext.r) / 2 ? -1 : 1;
          const m = ox * k * dir;
          a.vx += m * wa;
          b.vx -= m * wb;
        } else {
          const dir = ay + (a.ext.t + a.ext.b) / 2 < by + (b.ext.t + b.ext.b) / 2 ? -1 : 1;
          const m = oy * k * dir;
          a.vy += m * wa;
          b.vy -= m * wb;
        }
      }
    }
  };
  force.initialize = (n: LayoutNode[]) => {
    nodes = n;
  };
  return force;
}

/** Keep a footprint inside the drawing box (position clamp after a tick). */
export function clampToBox(n: LayoutNode, box: LayoutBox) {
  const inner = innerRect(box);
  if (n.x + n.ext.l < inner.l) {
    n.x = inner.l - n.ext.l;
    n.vx *= 0.5;
  } else if (n.x + n.ext.r > inner.r) {
    n.x = inner.r - n.ext.r;
    n.vx *= 0.5;
  }
  if (n.y + n.ext.t < inner.t) {
    n.y = inner.t - n.ext.t;
    n.vy *= 0.5;
  } else if (n.y + n.ext.b > inner.b) {
    n.y = inner.b - n.ext.b;
    n.vy *= 0.5;
  }
}

/** Clamp a would-be position (e.g. a drag target) so the footprint stays in the box. */
export function clampPoint(n: LayoutNode, x: number, y: number, box: LayoutBox): Point {
  const inner = innerRect(box);
  return {
    x: Math.min(Math.max(x, inner.l - n.ext.l), inner.r - n.ext.r),
    y: Math.min(Math.max(y, inner.t - n.ext.t), inner.b - n.ext.b),
  };
}

/* ---------------- label placement ---------------- */

function placeLabels(nodes: LayoutNode[], edges: [number, number][], box: LayoutBox, passes = 3) {
  const degree = new Array(nodes.length).fill(0);
  for (const [a, b] of edges) {
    degree[a]++;
    degree[b]++;
  }
  const order = nodes.map((n) => n.i).sort((a, b) => degree[b] - degree[a] || a - b);
  const inner = innerRect(box);

  for (let pass = 0; pass < passes; pass++) {
    for (const i of order) {
      const n = nodes[i];
      let best: Side = n.side;
      let bestCost = Infinity;
      for (const side of SIDES) {
        const lr = labelRect(n.x, n.y, n.lw, side);
        let cost = SIDE_COST[side];
        const outside =
          Math.max(0, inner.l - lr.l) +
          Math.max(0, lr.r - inner.r) +
          Math.max(0, inner.t - lr.t) +
          Math.max(0, lr.b - inner.b);
        cost += outside * 40;
        for (const m of nodes) {
          if (m === n) continue;
          const nb: Rect = { l: m.x - NODE_R - 3, r: m.x + NODE_R + 3, t: m.y - NODE_R - 3, b: m.y + NODE_R + 3 };
          cost += overlapArea(lr, nb) * 6;
          // labels must not touch, nor sit on one line close enough to read as one phrase
          const ml = labelRect(m.x, m.y, m.lw, m.side);
          cost += overlapArea(lr, { l: ml.l - 12, r: ml.r + 12, t: ml.t - 3, b: ml.b + 3 }) * 3;
        }
        // edges through the label (incident edges start outside the glyph)
        const grown: Rect = { l: lr.l - 2, r: lr.r + 2, t: lr.t - 1, b: lr.b + 1 };
        for (const [a, b] of edges) {
          const A = nodes[a];
          const B = nodes[b];
          let x0 = A.x;
          let y0 = A.y;
          let x1 = B.x;
          let y1 = B.y;
          if (a === i || b === i) {
            const len = Math.hypot(x1 - x0, y1 - y0) || 1;
            const ux = (x1 - x0) / len;
            const uy = (y1 - y0) / len;
            if (a === i) {
              x0 += ux * (NODE_R + 2);
              y0 += uy * (NODE_R + 2);
            } else {
              x1 -= ux * (NODE_R + 2);
              y1 -= uy * (NODE_R + 2);
            }
            if (segmentHitsRect(x0, y0, x1, y1, grown)) cost += 60;
          } else if (segmentHitsRect(x0, y0, x1, y1, grown)) {
            cost += 26;
          }
        }
        if (cost < bestCost - 0.01) {
          bestCost = cost;
          best = side;
        }
      }
      setSide(n, best);
    }
  }
}

/* ---------------- fit to box ---------------- */

/**
 * Largest scale s in [lo, hi] (about the centroid) so that the spread of the
 * scaled centres, extended by each node's footprint, fits into `room`. The
 * span is convex in s, so the feasible set is an interval: bisect it.
 */
function fitScale(p: number[], ext0: number[], ext1: number[], room: number, lo: number, hi: number) {
  const c = p.reduce((a, b) => a + b, 0) / p.length;
  const span = (s: number) => {
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < p.length; i++) {
      const q = c + (p[i] - c) * s;
      mn = Math.min(mn, q - ext0[i]);
      mx = Math.max(mx, q + ext1[i]);
    }
    return mx - mn;
  };
  if (span(lo) > room) return lo;
  if (span(hi) <= room) return hi;
  let a = lo;
  let b = hi;
  for (let k = 0; k < 32; k++) {
    const m = (a + b) / 2;
    if (span(m) <= room) a = m;
    else b = m;
  }
  return a;
}

function fitToBox(nodes: LayoutNode[], box: LayoutBox, maxScale: number, maxAniso: number) {
  const inner = innerRect(box);
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  let sx = fitScale(
    xs,
    nodes.map((n) => -n.ext.l),
    nodes.map((n) => n.ext.r),
    inner.r - inner.l,
    0.55,
    maxScale,
  );
  let sy = fitScale(
    ys,
    nodes.map((n) => -n.ext.t),
    nodes.map((n) => n.ext.b),
    inner.b - inner.t,
    0.55,
    maxScale,
  );
  // keep the drawing honest: only a mild anisotropic stretch
  if (sx > sy * maxAniso) sx = sy * maxAniso;
  if (sy > sx * maxAniso) sy = sx * maxAniso;
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  let l = Infinity;
  let r = -Infinity;
  let t = Infinity;
  let b = -Infinity;
  for (const n of nodes) {
    n.x = cx + (n.x - cx) * sx;
    n.y = cy + (n.y - cy) * sy;
    l = Math.min(l, n.x + n.ext.l);
    r = Math.max(r, n.x + n.ext.r);
    t = Math.min(t, n.y + n.ext.t);
    b = Math.max(b, n.y + n.ext.b);
  }
  // centre the footprint bounds in the box
  const dx = (inner.l + inner.r) / 2 - (l + r) / 2;
  const dy = (inner.t + inner.b) / 2 - (t + b) / 2;
  for (const n of nodes) {
    n.x += dx;
    n.y += dy;
  }
}

/* ---------------- lattice ---------------- */

function adjacency(count: number, edges: [number, number][]) {
  const adj: number[][] = Array.from({ length: count }, () => []);
  for (const [a, b] of edges) {
    adj[a].push(b);
    adj[b].push(a);
  }
  return adj;
}

function insideBox(n: LayoutNode, x: number, y: number, inner: Rect) {
  return (
    x + n.ext.l >= inner.l - 0.5 &&
    x + n.ext.r <= inner.r + 0.5 &&
    y + n.ext.t >= inner.t - 0.5 &&
    y + n.ext.b <= inner.b + 0.5
  );
}

/**
 * Snap node centres onto the lattice. Hubs first; each node takes the
 * cheapest lattice point within three steps, where cost is the distance moved
 * plus a penalty for every node that would sit on (or right next to) an edge
 * it is not part of. Every node/edge pair is checked when the last of its
 * three nodes is placed. Returns targets; does not move the nodes.
 */
export function snapTargets(nodes: LayoutNode[], box: LayoutBox, pitch: number, edges: [number, number][]): Point[] {
  const inner = innerRect(box);
  const o = gridOrigin(box, pitch);
  const count = nodes.length;
  const adj = adjacency(count, edges);
  const order = nodes.map((n) => n.i).sort((a, b) => adj[b].length - adj[a].length || a - b);
  const placed = new Array<boolean>(count).fill(false);
  const taken = new Set<string>();
  const out = nodes.map((n) => ({ x: n.x, y: n.y }));
  const minGap = pitch * 0.99;
  const clear = pitch * 0.42;

  for (const i of order) {
    const n = nodes[i];
    const gx = Math.round((n.x - o.x) / pitch);
    const gy = Math.round((n.y - o.y) / pitch);
    let best: { x: number; y: number; key: string; cost: number } | null = null;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        const key = `${gx + dx},${gy + dy}`;
        if (taken.has(key)) continue;
        const x = o.x + (gx + dx) * pitch;
        const y = o.y + (gy + dy) * pitch;
        if (!insideBox(n, x, y, inner)) continue;
        let near = false;
        for (let m = 0; m < count && !near; m++) near = placed[m] && Math.hypot(out[m].x - x, out[m].y - y) < minGap;
        if (near) continue;
        let cost = Math.hypot(x - n.x, y - n.y);
        for (const [a, b] of edges) {
          if (a === i || b === i || !placed[a] || !placed[b]) continue;
          if (distToSegment(x, y, out[a].x, out[a].y, out[b].x, out[b].y) < clear) cost += 48;
        }
        for (const j of adj[i]) {
          if (!placed[j]) continue;
          for (let m = 0; m < count; m++) {
            if (!placed[m] || m === j) continue;
            if (distToSegment(out[m].x, out[m].y, x, y, out[j].x, out[j].y) < clear) cost += 48;
          }
        }
        if (!best || cost < best.cost) best = { x, y, key, cost };
      }
    }
    if (best) {
      taken.add(best.key);
      out[i] = { x: best.x, y: best.y };
    }
    placed[i] = true;
  }
  return out;
}

/**
 * Structural cost of a placement: edge crossings, nodes grazing edges they
 * are not part of, incident edges leaving a node at nearly the same angle
 * (they read as one line), and distance from the reference composition.
 */
function structuralCost(pts: Point[], home: Point[], edges: [number, number][], adj: number[][], clear: number) {
  let c = 0;
  for (let e = 0; e < edges.length; e++) {
    const [a, b] = edges[e];
    for (let f = e + 1; f < edges.length; f++) {
      const [p, q] = edges[f];
      if (p === a || p === b || q === a || q === b) continue;
      if (segmentsCross(pts[a].x, pts[a].y, pts[b].x, pts[b].y, pts[p].x, pts[p].y, pts[q].x, pts[q].y)) c += 26;
    }
    for (let m = 0; m < pts.length; m++) {
      if (m === a || m === b) continue;
      if (distToSegment(pts[m].x, pts[m].y, pts[a].x, pts[a].y, pts[b].x, pts[b].y) < clear) c += 48;
    }
  }
  for (let i = 0; i < pts.length; i++) {
    const nb = adj[i];
    for (let u = 0; u < nb.length; u++) {
      const a1 = Math.atan2(pts[nb[u]].y - pts[i].y, pts[nb[u]].x - pts[i].x);
      for (let v = u + 1; v < nb.length; v++) {
        const a2 = Math.atan2(pts[nb[v]].y - pts[i].y, pts[nb[v]].x - pts[i].x);
        let d = Math.abs(a1 - a2);
        if (d > Math.PI) d = 2 * Math.PI - d;
        const deg = (d * 180) / Math.PI;
        if (deg < 20) c += (20 - deg) * 2.2;
      }
    }
    c += Math.hypot(pts[i].x - home[i].x, pts[i].y - home[i].y) * 0.12;
  }
  return c;
}

/**
 * Hill-climb on the lattice: move one node at a time to a neighbouring free
 * lattice point when that lowers the structural cost. Yields between passes.
 */
function* optimiseOnLattice(
  nodes: LayoutNode[],
  box: LayoutBox,
  pitch: number,
  edges: [number, number][],
  passes = 6,
): Generator<undefined, void, undefined> {
  const inner = innerRect(box);
  const count = nodes.length;
  const adj = adjacency(count, edges);
  const pts = nodes.map((n) => ({ x: n.x, y: n.y }));
  const home = nodes.map((n) => ({ x: n.x, y: n.y }));
  const clear = pitch * 0.42;
  const minGap = pitch * 0.99;
  let cost = structuralCost(pts, home, edges, adj, clear);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    for (let i = 0; i < count; i++) {
      const n = nodes[i];
      const x0 = pts[i].x;
      const y0 = pts[i].y;
      let bestX = x0;
      let bestY = y0;
      let bestCost = cost;
      for (const [dx, dy] of dirs) {
        const x = x0 + dx * pitch;
        const y = y0 + dy * pitch;
        if (!insideBox(n, x, y, inner)) continue;
        let near = false;
        for (let m = 0; m < count && !near; m++) near = m !== i && Math.hypot(pts[m].x - x, pts[m].y - y) < minGap;
        if (near) continue;
        pts[i].x = x;
        pts[i].y = y;
        const c = structuralCost(pts, home, edges, adj, clear);
        if (c < bestCost - 0.5) {
          bestCost = c;
          bestX = x;
          bestY = y;
        }
      }
      pts[i].x = bestX;
      pts[i].y = bestY;
      if (bestCost < cost) {
        cost = bestCost;
        improved = true;
      }
    }
    pts.forEach((p, i) => {
      nodes[i].x = p.x;
      nodes[i].y = p.y;
    });
    if (!improved) break;
    yield;
  }
}

/* ---------------- simulation ---------------- */

/** Category anchors (fractions of the inner box): LANG · WEB · CS · MATH */
const ANCHORS: [number, number][] = [
  [0.2, 0.24],
  [0.18, 0.78],
  [0.78, 0.22],
  [0.8, 0.76],
];

export type GraphLayout = {
  sim: Simulation<LayoutNode, LayoutLink>;
  nodes: LayoutNode[];
  box: LayoutBox;
  /** advance the simulation one tick (and keep footprints in the box) */
  step: () => void;
  /** true while the simulation still has energy */
  hot: () => boolean;
  /** re-run label placement (after a drag settles) */
  relabel: () => void;
  /** pin node i at (x, y) (drag) and reheat */
  pin: (i: number, x: number, y: number) => void;
  /** release a pinned node; it keeps the spot as its new home */
  release: (i: number) => void;
  /** lattice targets for the current positions */
  snap: () => Point[];
  /** adopt positions as the resting composition (homes + link rest lengths) */
  settleAt: (pts: Point[]) => void;
};

export function* layoutTask(
  input: LayoutInput,
  box: LayoutBox,
  seed = 0x5eed,
): Generator<undefined, GraphLayout, undefined> {
  const rand = mulberry32(seed);
  const inner = innerRect(box);
  const iw = inner.r - inner.l;
  const ih = inner.b - inner.t;
  const unit = Math.min(iw, ih);

  const nodes: LayoutNode[] = input.ids.map((id, i) => {
    const [ax, ay] = ANCHORS[input.groups[i]] ?? [0.5, 0.5];
    const x = inner.l + ax * iw + (rand() - 0.5) * unit * 0.3;
    const y = inner.t + ay * ih + (rand() - 0.5) * unit * 0.3;
    const lw = input.labelW[i];
    return { i, id, group: input.groups[i], lw, side: 0, ext: extFor(lw, 0), x, y, vx: 0, vy: 0, hx: x, hy: y };
  });
  const links: LayoutLink[] = input.edges.map(([a, b]) => ({ source: a, target: b, rest: 0 }));

  const dist = box.compact ? Math.max(40, unit * 0.14) : Math.max(64, unit * 0.15);
  const link: ForceLink<LayoutNode, LayoutLink> = forceLink<LayoutNode, LayoutLink>(links)
    .id((d) => d.i)
    .distance(dist)
    .strength(0.45);
  const fx: ForceX<LayoutNode> = forceX<LayoutNode>((d) => inner.l + (ANCHORS[d.group]?.[0] ?? 0.5) * iw).strength(0.07);
  const fy: ForceY<LayoutNode> = forceY<LayoutNode>((d) => inner.t + (ANCHORS[d.group]?.[1] ?? 0.5) * ih).strength(0.09);
  const charges = forceManyBody<LayoutNode>()
    .strength(box.compact ? -230 : -460)
    .distanceMax(unit * 0.9);

  const sim = forceSimulation<LayoutNode, LayoutLink>(nodes)
    .stop()
    .randomSource(mulberry32(seed ^ 0x9e3779b9))
    .velocityDecay(0.42)
    .force("link", link)
    .force("charge", charges)
    .force("collide", forceCollide<LayoutNode>(NODE_R + (box.compact ? 12 : 18)))
    .force("ax", fx)
    .force("ay", fy)
    .force("boxes", forceFootprints(0.4, 6));

  const step = () => {
    sim.tick();
    for (const n of nodes) clampToBox(n, box);
  };

  // 1. settle with provisional right-hand labels; place labels; settle again
  for (let k = 0; k < 260; k++) {
    step();
    if (k % 45 === 44) yield;
  }
  placeLabels(nodes, input.edges, box);
  yield;
  sim.alpha(0.25);
  for (let k = 0; k < 100; k++) {
    step();
    if (k % 45 === 44) yield;
  }
  placeLabels(nodes, input.edges, box);
  yield;

  // 2. fill the frame: scale about the centroid, re-place labels, fit again
  fitToBox(nodes, box, box.compact ? 1.7 : 1.9, 1.32);
  placeLabels(nodes, input.edges, box);
  fitToBox(nodes, box, 1.15, 1.32);
  placeLabels(nodes, input.edges, box, 2);
  for (const n of nodes) clampToBox(n, box);
  yield;

  // 3. lattice: snap (twice, labels may change sides), then hill-climb
  const snapNow = () =>
    box.pitch > 0 ? snapTargets(nodes, box, box.pitch, input.edges) : nodes.map((n) => ({ x: n.x, y: n.y }));
  if (box.pitch > 0) {
    for (let k = 0; k < 2; k++) {
      snapNow().forEach((p, i) => {
        nodes[i].x = p.x;
        nodes[i].y = p.y;
      });
      placeLabels(nodes, input.edges, box, 2);
      yield;
    }
    yield* optimiseOnLattice(nodes, box, box.pitch, input.edges);
    // 4. final labels
    placeLabels(nodes, input.edges, box, 3);
  }

  // 5. re-target the forces to the composition (see header)
  const settleAt = (pts: Point[]) => {
    pts.forEach((p, i) => {
      const n = nodes[i];
      n.x = p.x;
      n.y = p.y;
      n.hx = p.x;
      n.hy = p.y;
      n.vx = 0;
      n.vy = 0;
    });
    for (const l of links) {
      const s = l.source as LayoutNode;
      const t = l.target as LayoutNode;
      l.rest = Math.hypot(t.x - s.x, t.y - s.y);
    }
    // d3 caches accessor results on initialize: re-set them to re-read
    link.distance((l) => l.rest);
    fx.x((d) => d.hx);
    fy.y((d) => d.hy);
  };
  link.strength(0.4);
  fx.strength(0.06);
  fy.strength(0.06);
  settleAt(nodes.map((n) => ({ x: n.x, y: n.y })));
  charges.strength(box.compact ? -24 : -40).distanceMax(unit * 0.35);
  sim.force("collide", null).force("boxes", forceFootprints(0.5, 4));
  sim.alphaDecay(0.035).alpha(0);

  const reheat = (a: number) => {
    if (sim.alpha() < a) sim.alpha(a);
  };

  return {
    sim,
    nodes,
    box,
    step,
    hot: () => sim.alpha() > sim.alphaMin(),
    relabel: () => placeLabels(nodes, input.edges, box, 2),
    pin: (i, x, y) => {
      const n = nodes[i];
      const p = clampPoint(n, x, y, box);
      n.fx = p.x;
      n.fy = p.y;
      sim.alphaTarget(0.22);
      reheat(0.3);
    },
    release: (i) => {
      const n = nodes[i];
      n.hx = n.fx ?? n.x;
      n.hy = n.fy ?? n.y;
      n.fx = null;
      n.fy = null;
      fx.x((d) => d.hx);
      fy.y((d) => d.hy);
      sim.alphaTarget(0);
      reheat(0.12);
    },
    snap: snapNow,
    settleAt,
  };
}

/** Run the whole layout synchronously (tuning scripts, tests). */
export function createLayout(input: LayoutInput, box: LayoutBox, seed = 0x5eed): GraphLayout {
  const it = layoutTask(input, box, seed);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/**
 * Wireframe surface engine for the Mathematics plate.
 *
 * A height field z = f(x, y) on an n x n grid, projected by hand (yaw + pitch
 * + perspective, no WebGL) and drawn with hidden-line removal: the grid is cut
 * into bands perpendicular to the view direction and painted far -> near; each
 * band fills its quads with the ground tone (occluding what lies behind it),
 * then strokes its own grid lines in a handful of batched colour buckets
 * (height -> paper..violet, depth -> alpha). ~35 fills + ~250 strokes a frame.
 *
 * Between functions the surface does not crossfade: a reshaping front sweeps
 * across the grid (radial or planar), each vertex easing from its current
 * height to the new function when the front reaches it.
 */
import type { CanvasSize, Frame, Pointer } from "@/components/ui/Canvas2D";
import type { EquationKey } from "@/content/equations";
import { MUTE, PAPER, VIOLET, VIOLET_HI, clamp, damp, fmt, mix, monoFont, rgba, smoothstep } from "./palette";

type SurfaceKey = Extract<EquationKey, "surface" | "surfaceSaddle" | "surfaceGauss" | "surfaceRipple">;

export type SurfaceDef = {
  key: SurfaceKey;
  /** plain-text form (aria labels) */
  text: string;
  /** half-width of the square domain: x, y in [-domain, domain] */
  domain: number;
  domainText: string;
  /** the real function; readouts show its true values */
  f: (x: number, y: number) => number;
  /** plot height = scale * f + offset (plot units; the floor square is 2 x 2) */
  scale: number;
  offset: number;
};

const PI = Math.PI;

export const SURFACES: readonly SurfaceDef[] = [
  {
    key: "surface",
    text: "z = sin x cos y",
    domain: 2 * PI,
    domainText: "x, y ∈ [−2π, 2π]",
    f: (x, y) => Math.sin(x) * Math.cos(y),
    scale: 0.34,
    offset: 0,
  },
  {
    key: "surfaceSaddle",
    text: "z = x² − y²",
    domain: 1,
    domainText: "x, y ∈ [−1, 1]",
    f: (x, y) => x * x - y * y,
    scale: 0.5,
    offset: 0,
  },
  {
    key: "surfaceGauss",
    text: "z = e^−(x² + y²)",
    domain: 2.5,
    domainText: "x, y ∈ [−2.5, 2.5]",
    f: (x, y) => Math.exp(-(x * x + y * y)),
    scale: 0.98,
    offset: -0.38,
  },
  {
    key: "surfaceRipple",
    text: "z = sin r / r",
    domain: 3 * PI,
    domainText: "x, y ∈ [−3π, 3π]",
    f: (x, y) => {
      const r = Math.hypot(x, y);
      return r < 1e-9 ? 1 : Math.sin(r) / r;
    },
    scale: 0.82,
    offset: -0.12,
  },
];

/* ---------------------------------------------------------------- tuning */
const Z_FLOOR = -0.64;
const Z_CENTER = -0.04;
const CAM = 5.6; // camera distance (plot units)
const PITCH_MIN = 0.32;
const PITCH_MAX = 1.02;
const AUTO_YAW = 0.1; // rad/s idle rotation
const MORPH = 1.7; // s, sweep across the grid
const INTRO = 2.5; // s, first rise from the flat plane
const HOLD = 2.3; // s between automatic morphs (≈4 s per function)
const HOLD_USER = 7; // s after the visitor picked a function
const FRONT = 0.5; // share of the sweep each vertex spends changing
const HL = 7; // height colour levels
const DL = 5; // depth alpha levels
const TRACE = HL * DL; // bucket for the probe's cross-section lines
const NB = TRACE + 1;
const FILL = "rgba(6,6,8,0.9)";

type Origin = { kind: "radial"; u: number; v: number } | { kind: "planar"; du: number; dv: number };

/** DOM nodes the engine writes to directly (never React state per frame). */
export type SurfaceDom = {
  bars: (HTMLElement | null)[];
  probe: HTMLElement | null;
  probeX: HTMLElement | null;
  probeY: HTMLElement | null;
  probeZ: HTMLElement | null;
  cam: HTMLElement | null;
  yaw: HTMLElement | null;
  pitch: HTMLElement | null;
};

const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export class SurfaceSim {
  /** called when the active function changes (legend crossfade) */
  onFn: ((index: number) => void) | null = null;
  dom: SurfaceDom | null = null;

  private ctx: CanvasRenderingContext2D | null = null;
  private w = 1;
  private h = 1;
  private reduced = false;
  private font = "10px monospace";

  // grid
  private n = 0;
  private U = new Float32Array(0);
  private V = new Float32Array(0);
  private targets: Float32Array[] = [];
  /** display height range per function (colour is normalised to it) */
  private ranges: [number, number][] = [];
  private lo = -0.3;
  private hi = 0.3;
  private lo0 = -0.3;
  private hi0 = 0.3;
  private cur = new Float32Array(0);
  private from = new Float32Array(0);
  private to: Float32Array = new Float32Array(0);
  private delay = new Float32Array(0);
  private change = new Float32Array(0);
  // projection (per vertex)
  private sx = new Float32Array(0);
  private sy = new Float32Array(0);
  private sd = new Float32Array(0);
  private hl = new Float32Array(0);
  private dl = new Float32Array(0);
  private dn = new Float32Array(0);
  // batched strokes
  private maxSeg = 0;
  private segs = new Float32Array(0);
  private counts = new Int32Array(NB);
  private styles: string[] = [];

  // camera
  private yaw = -0.68;
  private pitch = 0.58;
  private pitch0 = 0.58;
  private yawVel = AUTO_YAW;
  private pitchVel = 0;
  private ox = 0;
  private oy = 0;
  private focal = 1;
  private cosY = 1;
  private sinY = 0;
  private cosP = 1;
  private sinP = 0;

  // function cycle
  private fn = 0;
  private prevFn = -1;
  private morphP = 1;
  private morphPe = 1;
  private morphDur = MORPH;
  private hold = 0;
  private holdDur = HOLD;
  private started = false;
  private wantIntro = false;
  private active = false;

  // interaction
  private clock = 0;
  private lastInteract = -99;
  private dragging = false;
  private pointer: Pointer | null = null;
  private probe = -1;
  private pin = -1;

  // housekeeping
  private lastDraw = 0;
  private lastDragMove = 0;
  private raf = 0;
  private shown = { probe: -2, probeFn: -1, yaw: -1, pitch: -1, bar: -1, barFn: -1 };

  constructor() {
    for (let h = 0; h < HL; h++) {
      const t = (h + 0.5) / HL;
      const col = mix(PAPER, VIOLET, smoothstep(0.55, 0.98, t));
      const ha = 0.45 + 0.55 * t;
      for (let d = 0; d < DL; d++) {
        const dn = (d + 0.5) / DL;
        const a = (0.12 + 0.8 * Math.pow(dn, 1.25)) * ha;
        this.styles[h * DL + d] = rgba(col, a);
      }
    }
    this.styles[TRACE] = rgba(VIOLET_HI, 0.95);
  }

  /* ----------------------------------------------------------- lifecycle */

  setup(s: CanvasSize & { reduced: boolean }) {
    this.ctx = s.ctx;
    this.w = s.w;
    this.h = s.h;
    this.reduced = s.reduced;
    this.font = monoFont(10);
    const n = s.w < 520 ? 28 : 36;
    if (n !== this.n) this.allocate(n);

    // fit the plot (floor square + heights) into the box under the legend
    const portrait = s.h / s.w > 1.2;
    this.pitch0 = portrait ? 0.74 : 0.58;
    if (this.clock - this.lastInteract > 4) this.pitch = this.pitch0;
    const top = clamp(s.h * 0.12, 52, 78);
    const bottom = 44;
    const availH = Math.max(80, s.h - top - bottom);
    const availW = Math.max(80, s.w - 24);
    const up = portrait ? 1.1 : 0.96; // projected extent above the centre (units)
    const down = portrait ? 1.58 : 1.51; // and below (the floor's near corner)
    const scale = Math.min(availW / (portrait ? 2.95 : 3.1), availH / (up + down));
    this.focal = scale * CAM;
    this.ox = s.w / 2;
    this.oy = top + up * scale + (availH - (up + down) * scale) / 2;

    if (this.reduced && !this.started) {
      this.started = true;
      this.cur.set(this.targets[this.fn]);
      [this.lo, this.hi] = this.ranges[this.fn];
    }
  }

  /**
   * Active = the plate in focus (its loop runs). The first activation raises
   * the landscape out of the flat plane. While inactive, redraws only answer
   * the pointer (probe, drag): time stands still, a picked function lands at once.
   */
  setActive(active: boolean) {
    this.active = active;
    if (active && !this.started) {
      this.wantIntro = true;
      this.requestRender();
    }
  }

  draw(f: Frame) {
    this.lastDraw = performance.now();
    this.pointer = f.pointer;
    this.frame(this.reduced || !this.active ? 0 : f.dt);
  }

  dispose() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.onFn = null;
    this.dom = null;
  }

  /* ---------------------------------------------------------- interaction */

  /** Function picked from the selector. */
  select(i: number) {
    this.lastInteract = this.clock;
    if (i === this.fn) {
      this.hold = 0;
      this.holdDur = HOLD_USER;
    } else {
      this.startMorph(i, { kind: "radial", u: 0, v: 0 }, MORPH, HOLD_USER);
    }
    this.requestRender();
  }

  beginDrag() {
    this.dragging = true;
    this.lastInteract = this.clock;
  }

  /** Mouse drag by (dx, dy) CSS px over `dt` seconds. */
  dragBy(dx: number, dy: number, dt: number) {
    const dyaw = dx * 0.0075;
    const dpitch = dy * 0.0048;
    this.yaw += dyaw;
    this.pitch = clamp(this.pitch + dpitch, PITCH_MIN, PITCH_MAX);
    const inv = 1 / Math.max(dt, 1 / 120);
    this.yawVel += (dyaw * inv - this.yawVel) * 0.5;
    this.pitchVel += (dpitch * inv - this.pitchVel) * 0.5;
    this.lastInteract = this.clock;
    this.lastDragMove = performance.now();
    this.requestRender();
  }

  endDrag() {
    this.dragging = false;
    this.lastInteract = this.clock;
    // released after holding still: no fling
    if (performance.now() - this.lastDragMove > 90) {
      this.yawVel = 0;
      this.pitchVel = 0;
    }
    if (this.reduced || !this.active) {
      this.yawVel = 0;
      this.pitchVel = 0;
    } else {
      this.yawVel = clamp(this.yawVel, -4, 4);
      this.pitchVel = clamp(this.pitchVel, -2, 2);
    }
    this.requestRender();
  }

  /** Mouse click without a drag: change one term, the landscape follows from there. */
  clickAt(x: number, y: number) {
    this.lastInteract = this.clock;
    const v = this.nearest(x, y, 44);
    const origin: Origin = v >= 0 ? { kind: "radial", u: this.U[v], v: this.V[v] } : { kind: "radial", u: 0, v: 0 };
    this.startMorph((this.fn + 1) % SURFACES.length, origin, MORPH, HOLD_USER);
    this.requestRender();
  }

  /** Touch tap: pin the probe to the nearest vertex (tap empty space to clear). */
  tapAt(x: number, y: number) {
    const v = this.nearest(x, y, 40);
    this.pin = v === this.pin ? -1 : v;
    this.requestRender();
  }

  /* -------------------------------------------------------------- engine */

  private allocate(n: number) {
    const count = n * n;
    this.n = n;
    this.U = new Float32Array(count);
    this.V = new Float32Array(count);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        this.U[j * n + i] = -1 + (2 * i) / (n - 1);
        this.V[j * n + i] = -1 + (2 * j) / (n - 1);
      }
    }
    this.targets = SURFACES.map((s) => {
      const out = new Float32Array(count);
      for (let k = 0; k < count; k++) out[k] = s.scale * s.f(this.U[k] * s.domain, this.V[k] * s.domain) + s.offset;
      return out;
    });
    this.ranges = this.targets.map((t) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < t.length; k++) {
        if (t[k] < lo) lo = t[k];
        if (t[k] > hi) hi = t[k];
      }
      return [lo, hi];
    });
    this.cur = new Float32Array(count);
    if (this.started) {
      this.cur.set(this.targets[this.fn]);
      [this.lo, this.hi] = this.ranges[this.fn];
    }
    this.from = new Float32Array(count);
    this.to = this.targets[this.fn];
    this.delay = new Float32Array(count);
    this.change = new Float32Array(count);
    this.morphP = 1;
    this.sx = new Float32Array(count);
    this.sy = new Float32Array(count);
    this.sd = new Float32Array(count);
    this.hl = new Float32Array(count);
    this.dl = new Float32Array(count);
    this.dn = new Float32Array(count);
    this.maxSeg = 3 * n;
    this.segs = new Float32Array(NB * this.maxSeg * 4);
    this.probe = -1;
    this.pin = -1;
  }

  private startMorph(target: number, origin: Origin, dur: number, hold: number) {
    if (!this.n) return;
    const changed = target !== this.fn;
    this.prevFn = this.started ? this.fn : -1;
    this.fn = target;
    this.to = this.targets[target];
    this.hold = 0;
    this.holdDur = hold;
    if (changed || !this.started) this.onFn?.(target);
    this.started = true;
    if (this.reduced || !this.active) {
      this.cur.set(this.to);
      this.change.fill(0);
      this.morphP = 1;
      [this.lo, this.hi] = this.ranges[target];
      return;
    }
    this.from.set(this.cur);
    this.lo0 = this.lo;
    this.hi0 = this.hi;
    const { U, V, delay } = this;
    const count = this.n * this.n;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < count; k++) {
      const d =
        origin.kind === "radial" ? Math.hypot(U[k] - origin.u, V[k] - origin.v) : U[k] * origin.du + V[k] * origin.dv;
      delay[k] = d;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    const span = hi - lo || 1;
    for (let k = 0; k < count; k++) delay[k] = (delay[k] - lo) / span;
    this.morphP = 0;
    this.morphDur = dur;
  }

  private autoOrigin(target: number): Origin {
    if (this.probe >= 0) return { kind: "radial", u: this.U[this.probe], v: this.V[this.probe] };
    if (target === 2 || target === 3) return { kind: "radial", u: 0, v: 0 };
    return target === 1 ? { kind: "planar", du: 1, dv: 0 } : { kind: "planar", du: Math.SQRT1_2, dv: Math.SQRT1_2 };
  }

  private requestRender() {
    if (this.raf || typeof window === "undefined") return;
    if (performance.now() - this.lastDraw < 60) return; // the loop is running
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.frame(0);
    });
  }

  private frame(dt: number) {
    if (!this.ctx || !this.n) return;
    this.step(dt);
    this.project();
    this.pick();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    this.drawFloor(ctx);
    this.drawSurface(ctx);
    this.drawProbe(ctx);
    this.writeDom();
  }

  private step(dt: number) {
    this.clock += dt;
    if (this.wantIntro) {
      this.wantIntro = false;
      this.startMorph(0, { kind: "radial", u: 0, v: 0 }, INTRO, HOLD);
    }

    // camera: idle rotation, inertia after a drag, pitch eases home
    if (!this.dragging && !this.reduced) {
      const target = AUTO_YAW * (this.probe >= 0 ? 0.22 : 1);
      this.yawVel += (target - this.yawVel) * damp(1.3, dt);
      this.yaw += this.yawVel * dt;
      this.pitchVel *= Math.exp(-3.5 * dt);
      this.pitch = clamp(this.pitch + this.pitchVel * dt, PITCH_MIN, PITCH_MAX);
      if (this.clock - this.lastInteract > 4) this.pitch += (this.pitch0 - this.pitch) * damp(0.5, dt);
    }

    // morph / cycle
    if (this.morphP < 1) {
      this.morphP = Math.min(1, this.morphP + dt / this.morphDur);
      const P = 1 - Math.pow(1 - this.morphP, 1.5); // front decelerates as it lands
      this.morphPe = P;
      const q = FRONT;
      const [tlo, thi] = this.ranges[this.fn];
      const pr = smoother(P);
      this.lo = this.lo0 + (tlo - this.lo0) * pr;
      this.hi = this.hi0 + (thi - this.hi0) * pr;
      const { cur, from, to, delay, change } = this;
      for (let k = 0; k < cur.length; k++) {
        const s = clamp((P - delay[k] * (1 - q)) / q, 0, 1);
        cur[k] = from[k] + (to[k] - from[k]) * smoother(s);
        change[k] = s > 0 && s < 1 ? Math.sin(PI * s) : 0;
      }
      if (this.morphP >= 1) {
        cur.set(to);
        change.fill(0);
        this.hold = 0;
        this.morphPe = 1;
      }
    } else if (this.started && !this.reduced && !this.dragging) {
      this.hold += dt;
      if (this.hold >= this.holdDur) {
        const next = (this.fn + 1) % SURFACES.length;
        this.startMorph(next, this.autoOrigin(next), MORPH, HOLD);
      }
    }
  }

  private project() {
    const { U, V, cur, sx, sy, sd, hl, dl, dn, change } = this;
    const cY = (this.cosY = Math.cos(this.yaw));
    const sY = (this.sinY = Math.sin(this.yaw));
    const cP = (this.cosP = Math.cos(this.pitch));
    const sP = (this.sinP = Math.sin(this.pitch));
    const F = this.focal;
    const ox = this.ox;
    const oy = this.oy;
    const R = (Math.abs(sY) + Math.abs(cY)) * cP + 0.55 * sP;
    const lo = this.lo;
    const invRange = 1 / Math.max(0.3, this.hi - this.lo);
    for (let k = 0; k < cur.length; k++) {
      const X = U[k];
      const Y = V[k];
      const Z = cur[k] - Z_CENTER;
      const x1 = X * cY - Y * sY;
      const y1 = X * sY + Y * cY;
      const up = y1 * sP + Z * cP;
      const depth = -y1 * cP + Z * sP;
      const s = F / (CAM - depth);
      sx[k] = ox + x1 * s;
      sy[k] = oy - up * s;
      sd[k] = depth;
      hl[k] = clamp((cur[k] - lo) * invRange, 0, 0.999) * HL;
      const d = clamp((depth + R) / (2 * R), 0, 0.999);
      dn[k] = d;
      dl[k] = Math.min(DL - 0.001, d * DL + change[k] * 1.7);
    }
  }

  private toScreen(X: number, Y: number, Zplot: number): [number, number] {
    const Z = Zplot - Z_CENTER;
    const x1 = X * this.cosY - Y * this.sinY;
    const y1 = X * this.sinY + Y * this.cosY;
    const up = y1 * this.sinP + Z * this.cosP;
    const depth = -y1 * this.cosP + Z * this.sinP;
    const s = this.focal / (CAM - depth);
    return [this.ox + x1 * s, this.oy - up * s];
  }

  /** Nearest vertex to a screen point, preferring vertices nearer the camera. */
  private nearest(x: number, y: number, radius: number): number {
    const { sx, sy, dn } = this;
    let best = -1;
    let bestScore = Infinity;
    for (let k = 0; k < sx.length; k++) {
      const dx = sx[k] - x;
      const dy = sy[k] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius) continue;
      const score = Math.sqrt(d2) - 12 * dn[k];
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best;
  }

  private pick() {
    const p = this.pointer;
    if (p && p.inside && p.type === "mouse" && !this.dragging) {
      this.probe = this.nearest(p.x, p.y, 30);
    } else if (this.pin >= 0) {
      this.probe = this.pin;
    } else {
      this.probe = -1;
    }
  }

  /* ------------------------------------------------------------- drawing */

  private drawFloor(ctx: CanvasRenderingContext2D) {
    const corners: [number, number][] = [
      this.toScreen(-1, -1, Z_FLOOR),
      this.toScreen(1, -1, Z_FLOOR),
      this.toScreen(1, 1, Z_FLOOR),
      this.toScreen(-1, 1, Z_FLOOR),
    ];
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(PAPER, 0.13);
    ctx.beginPath();
    ctx.moveTo(corners[0][0], corners[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i][0], corners[i][1]);
    ctx.closePath();
    ctx.stroke();

    // ticks + axis letters on the two edges nearest the camera
    const camX = -this.sinY;
    const camY = -this.cosY;
    const vNear = camY < 0 ? -1 : 1;
    const uNear = camX < 0 ? -1 : 1;
    ctx.strokeStyle = rgba(PAPER, 0.2);
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const t = -1 + i * 0.25;
      const len = i % 4 === 0 ? 0.06 : 0.03;
      let a = this.toScreen(t, vNear, Z_FLOOR);
      let b = this.toScreen(t, vNear * (1 + len), Z_FLOOR);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      a = this.toScreen(uNear, t, Z_FLOOR);
      b = this.toScreen(uNear * (1 + len), t, Z_FLOOR);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();

    ctx.font = this.font;
    ctx.fillStyle = rgba(MUTE, 0.95);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lx = this.toScreen(0, vNear * 1.2, Z_FLOOR);
    const ly = this.toScreen(uNear * 1.2, 0, Z_FLOOR);
    ctx.fillText("x", lx[0], lx[1]);
    ctx.fillText("y", ly[0], ly[1]);
  }

  private drawSurface(ctx: CanvasRenderingContext2D) {
    const { n, sx, sy, hl, dl, segs, counts, styles, maxSeg } = this;
    const camX = -this.sinY;
    const camY = -this.cosY;
    // bands perpendicular to the view direction, painted far -> near
    const rows = Math.abs(camY) >= Math.abs(camX);
    const strideL = rows ? n : 1;
    const strideM = rows ? 1 : n;
    const desc = rows ? camY < 0 : camX < 0;
    const pv = this.probe;
    const probeL = pv < 0 ? -1 : rows ? (pv / n) | 0 : pv % n;
    const probeM = pv < 0 ? -1 : rows ? pv % n : (pv / n) | 0;

    const push = (a: number, b: number, trace: boolean) => {
      const k = trace ? TRACE : (((hl[a] + hl[b]) * 0.5) | 0) * DL + (((dl[a] + dl[b]) * 0.5) | 0);
      const o = (k * maxSeg + counts[k]++) * 4;
      segs[o] = sx[a];
      segs[o + 1] = sy[a];
      segs[o + 2] = sx[b];
      segs[o + 3] = sy[b];
    };

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = FILL;
    for (let s = 0; s < n - 1; s++) {
      const band = desc ? n - 2 - s : s;
      const farL = desc ? band + 1 : band;
      const nearL = desc ? band : band + 1;
      const fBase = farL * strideL;
      const nBase = nearL * strideL;

      // 1. occluding fill (every quad wound the same way on screen)
      ctx.beginPath();
      for (let m = 0; m < n - 1; m++) {
        const a = fBase + m * strideM;
        const b = a + strideM;
        const d = nBase + m * strideM;
        const c = d + strideM;
        const cross = (sx[c] - sx[a]) * (sy[d] - sy[b]) - (sy[c] - sy[a]) * (sx[d] - sx[b]);
        ctx.moveTo(sx[a], sy[a]);
        if (cross >= 0) {
          ctx.lineTo(sx[b], sy[b]);
          ctx.lineTo(sx[c], sy[c]);
          ctx.lineTo(sx[d], sy[d]);
        } else {
          ctx.lineTo(sx[d], sy[d]);
          ctx.lineTo(sx[c], sy[c]);
          ctx.lineTo(sx[b], sy[b]);
        }
        ctx.closePath();
      }
      ctx.fill();

      // 2. this band's lines: far edge + rungs (+ near edge for the last band)
      counts.fill(0);
      for (let m = 0; m < n - 1; m++) push(fBase + m * strideM, fBase + (m + 1) * strideM, farL === probeL);
      for (let m = 0; m < n; m++) push(fBase + m * strideM, nBase + m * strideM, m === probeM);
      if (s === n - 2) {
        for (let m = 0; m < n - 1; m++) push(nBase + m * strideM, nBase + (m + 1) * strideM, nearL === probeL);
      }
      for (let k = 0; k < NB; k++) {
        const c = counts[k];
        if (!c) continue;
        ctx.strokeStyle = styles[k];
        ctx.lineWidth = k === TRACE ? 1.5 : 1;
        ctx.beginPath();
        let o = k * maxSeg * 4;
        for (let i = 0; i < c; i++, o += 4) {
          ctx.moveTo(segs[o], segs[o + 1]);
          ctx.lineTo(segs[o + 2], segs[o + 3]);
        }
        ctx.stroke();
      }
    }
  }

  private drawProbe(ctx: CanvasRenderingContext2D) {
    const k = this.probe;
    if (k < 0) return;
    const X = this.U[k];
    const Y = this.V[k];
    const x = this.sx[k];
    const y = this.sy[k];
    const foot = this.toScreen(X, Y, Z_FLOOR);

    // guides on the floor: from the foot to the two near edges
    const vNear = -this.cosY < 0 ? -1 : 1;
    const uNear = -this.sinY < 0 ? -1 : 1;
    const gx = this.toScreen(X, vNear, Z_FLOOR);
    const gy = this.toScreen(uNear, Y, Z_FLOOR);
    ctx.lineWidth = 1;
    ctx.setLineDash([1.5, 3]);
    ctx.strokeStyle = rgba(PAPER, 0.28);
    ctx.beginPath();
    ctx.moveTo(foot[0], foot[1]);
    ctx.lineTo(gx[0], gx[1]);
    ctx.moveTo(foot[0], foot[1]);
    ctx.lineTo(gy[0], gy[1]);
    ctx.stroke();

    // the dropped line to the base plane
    ctx.strokeStyle = rgba(VIOLET_HI, 0.8);
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(foot[0], foot[1]);
    ctx.stroke();
    ctx.setLineDash([]);

    // foot cross + edge ticks
    ctx.strokeStyle = rgba(PAPER, 0.6);
    ctx.beginPath();
    ctx.moveTo(foot[0] - 3.5, foot[1]);
    ctx.lineTo(foot[0] + 3.5, foot[1]);
    ctx.moveTo(foot[0], foot[1] - 3.5);
    ctx.lineTo(foot[0], foot[1] + 3.5);
    ctx.stroke();

    // vertex marker
    ctx.strokeStyle = rgba(VIOLET_HI, 1);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, PI * 2);
    ctx.stroke();
    ctx.fillStyle = rgba(PAPER, 1);
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, PI * 2);
    ctx.fill();
  }

  private writeDom() {
    const dom = this.dom;
    if (!dom) return;
    const shown = this.shown;

    // probe readout: the true (x, y, z) of the function whose shape that vertex
    // currently has (mid-morph, it switches as the front passes under it)
    const k = this.probe;
    let pf = this.fn;
    if (k >= 0 && this.morphP < 1 && this.prevFn >= 0) {
      const local = clamp((this.morphPe - this.delay[k] * (1 - FRONT)) / FRONT, 0, 1);
      if (local < 0.5) pf = this.prevFn;
    }
    if (k !== shown.probe || (k >= 0 && pf !== shown.probeFn)) {
      if (k >= 0) {
        const s = SURFACES[pf];
        const x = this.U[k] * s.domain;
        const y = this.V[k] * s.domain;
        if (dom.probeX) dom.probeX.textContent = fmt(x);
        if (dom.probeY) dom.probeY.textContent = fmt(y);
        if (dom.probeZ) dom.probeZ.textContent = fmt(s.f(x, y), 3);
      }
      if ((k >= 0) !== (shown.probe >= 0) || shown.probe === -2) {
        if (dom.probe) dom.probe.style.opacity = k >= 0 ? "1" : "0";
        if (dom.cam) dom.cam.style.opacity = k >= 0 ? "0" : "1";
      }
      shown.probe = k;
      shown.probeFn = pf;
    }

    // camera readout
    const yawDeg = Math.round((((this.yaw * 180) / PI) % 360) + 360) % 360;
    const pitchDeg = Math.round((this.pitch * 180) / PI);
    if (yawDeg !== shown.yaw && dom.yaw) {
      dom.yaw.textContent = String(yawDeg).padStart(3, "0") + "°";
      shown.yaw = yawDeg;
    }
    if (pitchDeg !== shown.pitch && dom.pitch) {
      dom.pitch.textContent = String(pitchDeg).padStart(2, "0") + "°";
      shown.pitch = pitchDeg;
    }

    // selector: time until the next automatic morph
    const total = this.morphDur + this.holdDur;
    const prog = this.reduced || !this.started ? 0 : clamp((this.morphP * this.morphDur + this.hold) / total, 0, 1);
    const q = Math.round(prog * 400) / 400;
    if (q !== shown.bar || shown.barFn !== this.fn) {
      dom.bars.forEach((el, i) => {
        if (el) el.style.transform = `scaleX(${i === this.fn ? q : 0})`;
      });
      shown.bar = q;
      shown.barFn = this.fn;
    }
  }
}

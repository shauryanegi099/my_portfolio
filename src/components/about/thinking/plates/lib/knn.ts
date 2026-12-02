/**
 * k-nearest-neighbours engine for the Machine-learning plate.
 *
 * - 90 seeded samples in three classes (two strays per class sit inside the
 *   other classes' territory, so k = 1 grows islands and k = 9 smooths them).
 * - Decision regions are a raster of 10 px cells, cached in an offscreen
 *   canvas at device resolution and recomputed incrementally: a k change runs
 *   a left -> right scan (the scan line IS the computation), an added sample
 *   recomputes outward from where it landed. Cells that change class flash.
 * - The query point is the cursor (idle: a slow Lissajous orbit). Lines draw
 *   out to its k nearest samples, the dashed circle is N_k(x), the label is
 *   the vote.
 * Distances are measured in screen space, so what looks nearest is nearest.
 */
import type { CanvasSize, Frame, Pointer } from "@/components/ui/Canvas2D";
import { FOG, PAPER, VIOLET, VIOLET_HI, clamp, damp, rgba } from "./palette";
import { gaussian, mulberry32 } from "./random";

export const CLASS_NAMES = ["A", "B", "C"] as const;
export const K_OPTIONS = [1, 3, 5, 9] as const;
export const MAX_ADDED = 40;

const MAX_K = 9;
const CELL = 10; // CSS px per raster cell

export type Sample = { u: number; v: number; c: number };

/** Deterministic dataset: same points on the server, the client, every visit. */
export function makeSamples(seed = 20261201): Sample[] {
  const rnd = mulberry32(seed);
  const centers = [
    [0.25, 0.38],
    [0.75, 0.34],
    [0.5, 0.78],
  ];
  const spread = [
    [0.13, 0.15],
    [0.12, 0.14],
    [0.16, 0.1],
  ];
  const out: Sample[] = [];
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < 28; i++) {
      out.push({
        u: clamp(centers[c][0] + gaussian(rnd) * spread[c][0], 0.01, 0.99),
        v: clamp(centers[c][1] + gaussian(rnd) * spread[c][1], 0.01, 0.99),
        c,
      });
    }
  }
  // strays: two per class inside the other classes' clusters
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < 2; i++) {
      const host = (c + 1 + i) % 3;
      out.push({
        u: clamp(centers[host][0] + gaussian(rnd) * 0.06, 0.01, 0.99),
        v: clamp(centers[host][1] + gaussian(rnd) * 0.06, 0.01, 0.99),
        c,
      });
    }
  }
  return out;
}

export const BASE_SAMPLES: readonly Sample[] = makeSamples();

export function countClasses(list: readonly Sample[]): [number, number, number] {
  const n: [number, number, number] = [0, 0, 0];
  for (const s of list) n[s.c]++;
  return n;
}

export type KnnDom = {
  label: HTMLElement | null;
  labelClass: HTMLElement | null;
  labelVotes: HTMLElement | null;
};

type Sweep =
  | { kind: "cols"; t: number; dur: number; next: number }
  | {
      kind: "radial";
      t: number;
      dur: number;
      next: number;
      x: number;
      y: number;
      order: Uint32Array;
      dist: Float32Array;
      maxR: number;
    };

const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

// data rectangle inside the plate (fractions of w / h), clear of the overlays
const DX0 = 0.06;
const DXW = 0.88;
const DY0 = 0.15;
const DYH = 0.72;

// region textures: one dot per cell, class read by tone + size
const DOT_A = rgba(PAPER, 0.26);
const DOT_B = rgba(FOG, 0.38);
const DOT_C = rgba(VIOLET, 0.5);
const WASH_C = rgba(VIOLET, 0.03);

// the raster lives in a plot band between the header row (legend, k) and the
// footer row (n), so type never sits on the dot matrix
const BAND_TOP = 56;
const BAND_BOTTOM = 48;
const BAND_SIDE = 12;
const CLASS_RGB = [PAPER, FOG, VIOLET] as const;

export class KnnSim {
  /** sample counts per class + how many the visitor added (event-driven, not per frame) */
  onData: ((counts: [number, number, number], added: number) => void) | null = null;
  dom: KnnDom | null = null;

  private ctx: CanvasRenderingContext2D | null = null;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private reduced = false;

  // samples (screen space)
  private samples: Sample[] = BASE_SAMPLES.map((s) => ({ ...s }));
  private added = 0;
  private count = 0;
  private readonly cap = BASE_SAMPLES.length + MAX_ADDED;
  private px = new Float32Array(this.cap);
  private py = new Float32Array(this.cap);
  private pc = new Int8Array(this.cap);
  private born = new Float32Array(this.cap).fill(-99);
  private k = 5;

  // raster
  private cols = 0;
  private rows = 0;
  private gx = 0;
  private gy = 0;
  private cls = new Int8Array(0);
  private flash = new Float32Array(0);
  private flashLive = false;
  private off: HTMLCanvasElement | null = null;
  private offCtx: CanvasRenderingContext2D | null = null;
  private boundary: Path2D | null = null;
  private boundaryDirty = false;
  private revealed = false;
  private sweep: Sweep | null = null;
  private sweepP = 0;
  private wantIntro = false;
  private introAt = -99;
  private active = false;

  // query
  private pointer: Pointer | null = null;
  private qx = 0;
  private qy = 0;
  private qInit = false;
  private qAlpha = 0;
  private pinX = 0;
  private pinY = 0;
  private pinUntil = -1;
  private rDisp = 0;
  private nbr = new Int32Array(MAX_K);
  private nbrN = 0;
  private isNbr = new Uint8Array(this.cap);
  private nbrSince = new Float32Array(this.cap);
  private pred = -1;
  private predVotes = 0;
  private labelLeft = false;
  private labelBelow = false;
  private labelW = 0;

  // knn scratch
  private bd = new Float64Array(MAX_K);
  private bi = new Int32Array(MAX_K);
  private bm = 0;
  private tv = new Int32Array(3);

  // housekeeping
  private clock = 0;
  private lastDraw = 0;
  private raf = 0;
  private shown = { cls: -2, votes: -1, k: -1, alpha: -1 };

  /* ----------------------------------------------------------- lifecycle */

  setup(s: CanvasSize & { reduced: boolean }) {
    this.ctx = s.ctx;
    this.w = s.w;
    this.h = s.h;
    this.dpr = s.dpr;
    this.reduced = s.reduced;
    this.mapSamples();

    const bandH = s.h - BAND_TOP - BAND_BOTTOM;
    this.cols = Math.max(1, Math.floor((s.w - 2 * BAND_SIDE) / CELL));
    this.rows = Math.max(1, Math.floor(bandH / CELL));
    this.gx = Math.floor((s.w - this.cols * CELL) / 2);
    this.gy = BAND_TOP + Math.floor((bandH - this.rows * CELL) / 2);
    const total = this.cols * this.rows;
    this.cls = new Int8Array(total).fill(-1);
    this.flash = new Float32Array(total);
    this.flashLive = false;
    this.boundary = null;
    this.sweep = null;

    if (typeof document !== "undefined") {
      this.off ??= document.createElement("canvas");
      this.off.width = s.ctx.canvas.width;
      this.off.height = s.ctx.canvas.height;
      this.offCtx = this.off.getContext("2d");
    }

    if (this.reduced) this.revealed = true;
    if (this.revealed) this.computeAll(false);
    this.qInit = false;
  }

  /**
   * Active = the plate in focus (its loop runs). The first activation computes
   * the regions in a visible scan. While inactive, redraws only answer the
   * pointer: time stands still and every change lands at once.
   */
  setActive(active: boolean) {
    this.active = active;
    if (active && !this.revealed) {
      this.wantIntro = true;
      this.requestRender();
    }
  }

  draw(f: Frame) {
    this.lastDraw = performance.now();
    this.pointer = f.pointer;
    this.frame(this.instant ? 0 : f.dt);
  }

  /** no animation: reduced motion, or a paused (inactive) plate */
  private get instant() {
    return this.reduced || !this.active;
  }

  dispose() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.onData = null;
    this.dom = null;
  }

  /* ---------------------------------------------------------- interaction */

  setK(k: number) {
    if (k === this.k) return;
    this.k = k;
    this.shown.k = -1;
    if (!this.revealed) return;
    if (this.instant) this.computeAll(false);
    else this.sweep = { kind: "cols", t: 0, dur: 0.95, next: 0 };
    this.requestRender();
  }

  /** Click / tap: add a sample of the predicted class where it landed. */
  addAt(x: number, y: number, pin: boolean): boolean {
    if (pin) {
      this.pinX = x;
      this.pinY = y;
      this.pinUntil = this.clock + 5;
    }
    const inBand =
      x >= this.gx && x <= this.gx + this.cols * CELL && y >= this.gy && y <= this.gy + this.rows * CELL;
    if (!inBand || this.added >= MAX_ADDED || this.count >= this.cap) {
      this.requestRender();
      return false;
    }
    const c = this.classify(x, y, this.k);
    if (c < 0) return false;
    const u = (x / this.w - DX0) / DXW;
    const v = (y / this.h - DY0) / DYH;
    this.samples.push({ u, v, c });
    const i = this.count++;
    this.px[i] = x;
    this.py[i] = y;
    this.pc[i] = c;
    this.born[i] = this.instant ? -99 : this.clock;
    this.added++;
    this.emit();
    if (this.revealed) {
      if (this.instant) this.computeAll(false);
      else this.startRadial(x, y, 0.85);
    }
    this.requestRender();
    return true;
  }

  reset() {
    if (!this.added) return;
    this.samples = BASE_SAMPLES.map((s) => ({ ...s }));
    this.added = 0;
    this.mapSamples();
    this.isNbr.fill(0);
    this.nbrN = 0;
    this.emit();
    if (this.revealed) {
      if (this.instant) this.computeAll(false);
      else this.sweep = { kind: "cols", t: 0, dur: 0.95, next: 0 };
    }
    this.requestRender();
  }

  /* -------------------------------------------------------------- engine */

  private emit() {
    this.onData?.(countClasses(this.samples), this.added);
  }

  private mapX(u: number) {
    return this.w * (DX0 + DXW * u);
  }

  private mapY(v: number) {
    return this.h * (DY0 + DYH * v);
  }

  private mapSamples() {
    const list = this.samples;
    this.count = Math.min(list.length, this.cap);
    for (let i = 0; i < this.count; i++) {
      this.px[i] = this.mapX(list[i].u);
      this.py[i] = this.mapY(list[i].v);
      this.pc[i] = list[i].c;
      if (i < BASE_SAMPLES.length) this.born[i] = -99;
    }
  }

  /** k nearest samples of (x, y) into bd/bi (sorted); returns the voted class. */
  private classify(x: number, y: number, k: number): number {
    const { px, py, pc, bd, bi, tv } = this;
    const n = this.count;
    const kk = Math.min(k, n);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const dx = px[i] - x;
      const dy = py[i] - y;
      const d = dx * dx + dy * dy;
      let j: number;
      if (m < kk) j = m++;
      else if (d < bd[kk - 1]) j = kk - 1;
      else continue;
      while (j > 0 && bd[j - 1] > d) {
        bd[j] = bd[j - 1];
        bi[j] = bi[j - 1];
        j--;
      }
      bd[j] = d;
      bi[j] = i;
    }
    this.bm = m;
    tv[0] = tv[1] = tv[2] = 0;
    for (let j = 0; j < m; j++) tv[pc[bi[j]]]++;
    const max = Math.max(tv[0], tv[1], tv[2]);
    // tie -> the class of the nearest sample among the tied classes
    for (let j = 0; j < m; j++) if (tv[pc[bi[j]]] === max) return pc[bi[j]];
    return -1;
  }

  private computeCell(idx: number, flashIt: boolean) {
    const c = idx % this.cols;
    const r = (idx / this.cols) | 0;
    const k = this.classify(this.gx + (c + 0.5) * CELL, this.gy + (r + 0.5) * CELL, this.k);
    const old = this.cls[idx];
    if (k === old) return;
    if (flashIt && old >= 0) {
      this.flash[idx] = 1;
      this.flashLive = true;
    }
    this.cls[idx] = k;
    this.paintCell(idx);
    this.boundaryDirty = true;
  }

  private computeAll(flashIt: boolean) {
    for (let i = 0; i < this.cls.length; i++) this.computeCell(i, flashIt);
    this.sweep = null;
  }

  /** Cell texture in device pixels (integer rects: exact clears, no seams). */
  private paintCell(idx: number) {
    const o = this.offCtx;
    if (!o) return;
    const d = this.dpr;
    const c = idx % this.cols;
    const r = (idx / this.cols) | 0;
    const x0 = Math.round((this.gx + c * CELL) * d);
    const y0 = Math.round((this.gy + r * CELL) * d);
    const cw = Math.round((this.gx + (c + 1) * CELL) * d) - x0;
    const ch = Math.round((this.gy + (r + 1) * CELL) * d) - y0;
    o.clearRect(x0, y0, cw, ch);
    const k = this.cls[idx];
    if (k < 0) return;
    if (k === 2) {
      o.fillStyle = WASH_C;
      o.fillRect(x0, y0, cw, ch);
    }
    const s = Math.max(1, Math.round((k === 1 ? 1.5 : 2) * d));
    o.fillStyle = k === 0 ? DOT_A : k === 1 ? DOT_B : DOT_C;
    o.fillRect(x0 + ((cw - s) >> 1), y0 + ((ch - s) >> 1), s, s);
  }

  private startRadial(x: number, y: number, dur: number) {
    const total = this.cls.length;
    const dist = new Float32Array(total);
    let maxR = 0;
    for (let i = 0; i < total; i++) {
      const c = i % this.cols;
      const r = (i / this.cols) | 0;
      const d = Math.hypot(this.gx + (c + 0.5) * CELL - x, this.gy + (r + 0.5) * CELL - y);
      dist[i] = d;
      if (d > maxR) maxR = d;
    }
    const order = new Uint32Array(total);
    for (let i = 0; i < total; i++) order[i] = i;
    order.sort((a, b) => dist[a] - dist[b]);
    this.sweep = { kind: "radial", t: 0, dur, next: 0, x, y, order, dist, maxR };
  }

  private rebuildBoundary() {
    const p = new Path2D();
    const { cols, rows, cls, gx, gy } = this;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const a = cls[i];
        if (a < 0) continue;
        if (c + 1 < cols) {
          const b = cls[i + 1];
          if (b >= 0 && b !== a) {
            const x = gx + (c + 1) * CELL;
            p.moveTo(x, gy + r * CELL);
            p.lineTo(x, gy + (r + 1) * CELL);
          }
        }
        if (r + 1 < rows) {
          const b = cls[i + cols];
          if (b >= 0 && b !== a) {
            const y = gy + (r + 1) * CELL;
            p.moveTo(gx + c * CELL, y);
            p.lineTo(gx + (c + 1) * CELL, y);
          }
        }
      }
    }
    this.boundary = p;
    this.boundaryDirty = false;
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
    if (!this.ctx || !this.cols) return;
    this.step(dt);
    this.render(this.ctx);
    this.writeDom();
  }

  private step(dt: number) {
    this.clock += dt;
    if (this.wantIntro) {
      this.wantIntro = false;
      this.revealed = true;
      this.introAt = this.clock;
      if (this.reduced) this.computeAll(false);
      else this.sweep = { kind: "cols", t: 0, dur: 1.5, next: 0 };
    }

    // incremental recompute
    const sw = this.sweep;
    if (sw) {
      sw.t += dt;
      const p = clamp(sw.t / sw.dur, 0, 1);
      if (sw.kind === "cols") {
        const e = easeInOut(p);
        const target = p >= 1 ? this.cols : Math.min(this.cols, Math.ceil(e * this.cols));
        for (let c = sw.next; c < target; c++) {
          for (let r = 0; r < this.rows; r++) this.computeCell(r * this.cols + c, true);
        }
        sw.next = target;
        this.sweepP = e;
      } else {
        const e = easeOut(p);
        const R = p >= 1 ? Infinity : e * sw.maxR;
        while (sw.next < sw.order.length && sw.dist[sw.order[sw.next]] <= R) {
          this.computeCell(sw.order[sw.next++], true);
        }
        this.sweepP = e;
      }
      if (p >= 1) this.sweep = null;
    }

    if (this.flashLive) {
      let any = false;
      const f = this.flash;
      const dec = dt / 0.9;
      for (let i = 0; i < f.length; i++) {
        if (f[i] > 0) {
          f[i] = Math.max(0, f[i] - dec);
          if (f[i] > 0) any = true;
        }
      }
      this.flashLive = any;
    }

    // query point: cursor > pinned tap > idle orbit (reduced: a fixed demo spot)
    const p = this.pointer;
    let tx: number;
    let ty: number;
    let rate = 2.2;
    if (p && p.inside && p.type === "mouse") {
      tx = p.x;
      ty = p.y;
      rate = 24;
      this.pinUntil = -1;
    } else if (this.clock < this.pinUntil) {
      tx = this.pinX;
      ty = this.pinY;
      rate = 12;
    } else if (this.reduced) {
      tx = this.mapX(0.47);
      ty = this.mapY(0.55);
    } else {
      const t = this.clock;
      tx = this.mapX(0.5 + 0.34 * Math.cos(0.2 * t + 0.4));
      ty = this.mapY(0.5 + 0.32 * Math.sin(0.29 * t + 1.3));
    }
    if (!this.qInit || this.instant) {
      this.qx = tx;
      this.qy = ty;
      this.qInit = true;
    } else {
      const a = damp(rate, dt);
      this.qx += (tx - this.qx) * a;
      this.qy += (ty - this.qy) * a;
    }
    // the reticle replaces the system cursor, so it shows whenever a mouse is
    // over the plate (even before the intro, even on a paused plate)
    const mouseIn = !!(p && p.inside && p.type === "mouse");
    const visible = this.reduced || mouseIn || (this.revealed && this.clock - this.introAt > 0.7);
    if (this.instant) {
      if (visible) this.qAlpha = 1;
    } else {
      this.qAlpha += ((visible ? 1 : 0) - this.qAlpha) * damp(mouseIn ? 14 : 5, dt);
    }

    // the vote
    this.pred = this.classify(this.qx, this.qy, this.k);
    const m = this.bm;
    let votes = 0;
    for (let j = 0; j < m; j++) {
      const i = this.bi[j];
      if (this.pc[i] === this.pred) votes++;
      if (!this.isNbr[i]) this.nbrSince[i] = this.clock;
    }
    this.predVotes = votes;
    for (let j = 0; j < this.nbrN; j++) this.isNbr[this.nbr[j]] = 0;
    for (let j = 0; j < m; j++) {
      this.isNbr[this.bi[j]] = 1;
      this.nbr[j] = this.bi[j];
    }
    this.nbrN = m;
    const r = m ? Math.sqrt(this.bd[m - 1]) : 0;
    this.rDisp = this.instant || this.rDisp === 0 ? r : this.rDisp + (r - this.rDisp) * damp(16, dt);
  }

  /* ------------------------------------------------------------- drawing */

  private render(ctx: CanvasRenderingContext2D) {
    const { w, h } = this;
    ctx.clearRect(0, 0, w, h);

    // 1. decision regions (cached raster) + flashes + boundary
    if (this.off && (this.revealed || this.sweep)) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.off, 0, 0);
      ctx.restore();
    }
    if (this.flashLive) this.drawFlashes(ctx);
    if (this.boundaryDirty) this.rebuildBoundary();
    if (this.boundary) {
      ctx.lineWidth = 1;
      ctx.lineCap = "square";
      ctx.strokeStyle = rgba(PAPER, 0.26);
      ctx.stroke(this.boundary);
    }

    // 2. the computation front (clipped to the plot band)
    const sw = this.sweep;
    if (sw) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.gx, this.gy, this.cols * CELL, this.rows * CELL);
      ctx.clip();
      const fade = 1 - clamp((sw.t / sw.dur - 0.8) / 0.2, 0, 1);
      ctx.lineWidth = 1;
      ctx.lineCap = "butt";
      if (sw.kind === "cols") {
        const x = this.gx + this.sweepP * this.cols * CELL;
        ctx.strokeStyle = rgba(VIOLET, 0.85 * fade);
        ctx.beginPath();
        ctx.moveTo(x, this.gy);
        ctx.lineTo(x, this.gy + this.rows * CELL);
        ctx.stroke();
      } else {
        ctx.strokeStyle = rgba(VIOLET, 0.6 * fade);
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, Math.max(0.1, this.sweepP * sw.maxR), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. the query: N_k(x), lines out to the neighbours
    const qa = this.qAlpha;
    const { qx, qy } = this;
    if (qa > 0.01 && this.nbrN) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.gx, this.gy, this.cols * CELL, this.rows * CELL);
      ctx.clip();
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = rgba(VIOLET, 0.42 * qa);
      ctx.beginPath();
      ctx.arc(qx, qy, Math.max(0.1, this.rDisp), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);

      ctx.strokeStyle = rgba(VIOLET, 0.85 * qa);
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let j = 0; j < this.nbrN; j++) {
        const i = this.nbr[j];
        const L = this.instant ? 1 : easeOut(clamp((this.clock - this.nbrSince[i]) / 0.26, 0, 1));
        ctx.moveTo(qx, qy);
        ctx.lineTo(qx + (this.px[i] - qx) * L, qy + (this.py[i] - qy) * L);
      }
      ctx.stroke();
    }

    // 4. samples, batched per class (dot / ring / square)
    this.drawSamples(ctx);

    if (qa > 0.01) {
      // neighbour rings
      if (this.nbrN) {
        ctx.strokeStyle = rgba(VIOLET_HI, 0.9 * qa);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let j = 0; j < this.nbrN; j++) {
          const i = this.nbr[j];
          ctx.moveTo(this.px[i] + 7.5, this.py[i]);
          ctx.arc(this.px[i], this.py[i], 7.5, 0, Math.PI * 2);
        }
        ctx.stroke();
      }
      // reticle
      ctx.strokeStyle = rgba(PAPER, 0.95 * qa);
      ctx.lineWidth = 1.25;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(qx - 12, qy);
      ctx.lineTo(qx - 4, qy);
      ctx.moveTo(qx + 4, qy);
      ctx.lineTo(qx + 12, qy);
      ctx.moveTo(qx, qy - 12);
      ctx.lineTo(qx, qy - 4);
      ctx.moveTo(qx, qy + 4);
      ctx.lineTo(qx, qy + 12);
      ctx.stroke();
      ctx.fillStyle = rgba(PAPER, qa);
      ctx.beginPath();
      ctx.arc(qx, qy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFlashes(ctx: CanvasRenderingContext2D) {
    const { flash, cols, gx, gy } = this;
    for (let level = 1; level <= 4; level++) {
      const lo = (level - 1) / 4;
      const hi = level / 4;
      let any = false;
      ctx.beginPath();
      for (let i = 0; i < flash.length; i++) {
        const f = flash[i];
        if (f <= lo || f > hi) continue;
        const c = i % cols;
        const r = (i / cols) | 0;
        ctx.rect(gx + c * CELL + 1, gy + r * CELL + 1, CELL - 1, CELL - 1);
        any = true;
      }
      if (any) {
        ctx.fillStyle = rgba(VIOLET_HI, 0.3 * ((lo + hi) / 2));
        ctx.fill();
      }
    }
  }

  private drawSamples(ctx: CanvasRenderingContext2D) {
    const { px, py, pc, born, count, clock } = this;
    const scaleOf = (i: number) => {
      const t = clock - born[i];
      return t >= 0.45 ? 1 : easeOut(clamp(t / 0.45, 0, 1));
    };
    // A: dots
    ctx.fillStyle = rgba(PAPER, 0.95);
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      if (pc[i] !== 0) continue;
      const r = 2.75 * scaleOf(i);
      ctx.moveTo(px[i] + r, py[i]);
      ctx.arc(px[i], py[i], r, 0, Math.PI * 2);
    }
    ctx.fill();
    // B: rings
    ctx.strokeStyle = rgba(FOG, 0.95);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      if (pc[i] !== 1) continue;
      const r = 3.3 * scaleOf(i);
      ctx.moveTo(px[i] + r, py[i]);
      ctx.arc(px[i], py[i], r, 0, Math.PI * 2);
    }
    ctx.stroke();
    // C: squares
    ctx.fillStyle = rgba(VIOLET, 1);
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      if (pc[i] !== 2) continue;
      const s = 5.6 * scaleOf(i);
      ctx.rect(px[i] - s / 2, py[i] - s / 2, s, s);
    }
    ctx.fill();
    // a ring expands from each freshly added sample
    if (!this.reduced) {
      ctx.lineWidth = 1;
      for (let i = BASE_SAMPLES.length; i < count; i++) {
        const t = clock - born[i];
        if (t < 0 || t > 0.8) continue;
        const e = easeOut(t / 0.8);
        ctx.strokeStyle = rgba(CLASS_RGB[pc[i]], 0.7 * (1 - e));
        ctx.beginPath();
        ctx.arc(px[i], py[i], 4 + 18 * e, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private writeDom() {
    const dom = this.dom;
    if (!dom || !dom.label) return;
    const { qx, qy, w, h } = this;
    // sit on the side away from the neighbours, unless an edge forbids it
    let cx = 0;
    let cy = 0;
    for (let j = 0; j < this.nbrN; j++) {
      cx += this.px[this.nbr[j]] - qx;
      cy += this.py[this.nbr[j]] - qy;
    }
    if (cx > 6) this.labelLeft = true;
    else if (cx < -6) this.labelLeft = false;
    if (cy < -6) this.labelBelow = true;
    else if (cy > 6) this.labelBelow = false;
    if (this.pred !== this.shown.cls || this.predVotes !== this.shown.votes || this.k !== this.shown.k) {
      if (dom.labelClass) dom.labelClass.textContent = this.pred >= 0 ? CLASS_NAMES[this.pred] : "?";
      if (dom.labelVotes) dom.labelVotes.textContent = `${this.predVotes}/${this.nbrN}`;
      this.shown.cls = this.pred;
      this.shown.votes = this.predVotes;
      this.shown.k = this.k;
      this.labelW = dom.label.offsetWidth; // layout read only when the text changes
    }
    const W = this.labelW || 180;
    const H = 20;
    // preferred side, then keep the whole label inside the plot band
    let lx = this.labelLeft ? qx - 16 - W : qx + 16;
    if (lx < 4) lx = qx + 16;
    if (lx + W > w - 4) lx = qx - 16 - W;
    lx = clamp(lx, 4, Math.max(4, w - 4 - W));
    let ly = this.labelBelow ? qy + 14 : qy - 14 - H;
    const top = this.gy;
    const bottom = Math.min(h, this.gy + this.rows * CELL);
    if (ly < top) ly = qy + 14;
    if (ly + H > bottom) ly = qy - 14 - H;
    ly = clamp(ly, top, Math.max(top, bottom - H));
    dom.label.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0)`;
    const a = Math.round(this.qAlpha * 100) / 100;
    if (a !== this.shown.alpha) {
      dom.label.style.opacity = String(a);
      this.shown.alpha = a;
    }
  }
}

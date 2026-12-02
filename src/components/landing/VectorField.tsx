"use client";

/**
 * <VectorField> — FIG. 1, the hero's live figure.
 *
 * A lattice of short segments, each aligned to F(x, y, t), where
 *
 *   F = ambient flow    curl of three slowly rotating plane waves + a weak drift
 *     + point charge    q·R0² / r² along r̂ (the cursor; idles along a slow
 *                       Lissajous path when nobody is pointing)
 *     + click pulses    a ring wave that twists segments as it passes
 *
 * Segment length and alpha encode |F|; the few segments nearest the charge
 * turn violet. Everything is batched: segments are bucketed by alpha band and
 * each band is one beginPath()/stroke() (≈ 12 strokes per frame, ≤ ~2,400
 * segments). No React state per frame: the live |F| readout is written straight
 * into a DOM node from the draw loop.
 *
 * The figure owns the whole hero: pointer events that land on overlay content
 * (headline, intro, terminal) are re-dispatched to the canvas, so the charge
 * follows the cursor everywhere in `hostRef` and <Canvas2D>'s reduced-motion
 * redraw-on-move keeps working.
 *
 * THE NAME IN THE FIELD. When `nameRef` is given (the hero's h1, one
 * [data-ch] span per letter), the letterforms are rasterised into a grid and a
 * distance transform finds, for every point near them, the nearest point of
 * ink and the direction to it. A second, finer lattice of short segments lives
 * in that band and lies TANGENT to the outlines, the way iron filings settle
 * around a magnet; the coarse lattice gives way to it. How strongly the name
 * holds its field is `halo` (0..1, eased; the hero turns it up once the name
 * has compiled and down as it leaves). A slow band of light sweeps along the
 * name, and the charge (the cursor, or its idle path along the name) brightens
 * the filings it passes.
 *
 * Reduced motion: static field (no intro, no flow animation, no pulses), but
 * it still reacts to the pointer on every move.
 */
import { useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import Canvas2D, { type CanvasSize, type Frame, type Pointer } from "@/components/ui/Canvas2D";

type Props = {
  className?: string;
  /** Element whose pointer events drive the charge (the hero section). */
  hostRef?: RefObject<HTMLElement | null>;
  /** Element whose bottom-left corner the intro wave radiates from (the h1). */
  originRef?: RefObject<HTMLElement | null>;
  /** Element the idle charge keeps clear of (the terminal). */
  avoidRef?: RefObject<HTMLElement | null>;
  /** Receives the live `|F| = …  (x …, y …)` readout. */
  readoutRef?: RefObject<HTMLElement | null>;
  /** The name (an element whose [data-ch] spans are the letters): the field wraps around it. */
  nameRef?: RefObject<HTMLElement | null>;
  /** Element whose box the idle charge wanders (default: the open band above `originRef`). */
  idleRef?: RefObject<HTMLElement | null>;
  /** Receives the field's imperative API once it exists. */
  apiRef?: MutableRefObject<FieldApi | null>;
};

export type FieldApi = {
  /** A ring wave from a point in client (viewport) coordinates; strength 0..1. */
  pulseAt: (clientX: number, clientY: number, strength?: number) => void;
  /** How strongly the name holds its field, 0..1 (eased toward). */
  setHalo: (v: number) => void;
  /** Rebuild the name's outline (call after its layout or font changed). */
  refreshName: () => void;
};

/* ---------- palette (rgb of the design tokens) ---------- */
const PAPER = "236,235,230";
const VIOLET = "139,123,255";
const VIOLET_HI = "182,171,255";

/* ---------- alpha bands: one stroke() per band ---------- */
const BANDS = 10;
const A_MIN = 0.04;
const A_MAX = 0.52;
const A_STEP = (A_MAX - A_MIN) / BANDS;
const BAND_STYLE = Array.from(
  { length: BANDS },
  (_, i) => `rgba(${PAPER},${(A_MIN + (i + 0.5) * A_STEP).toFixed(3)})`,
);
/** two extra violet bands: the charge's core and its first ring */
const VIOLET_STYLE = [`rgba(${VIOLET_HI},0.95)`, `rgba(${VIOLET},0.62)`];
const NB = BANDS + 2;

/* ---------- ambient flow ---------- */
// lambda is relative to the field's length scale; w = rotation of the wave
// vector (rad/s), pw = phase drift (rad/s). Slow on purpose: the field should
// read as weather, not as an animation.
const WAVES = [
  { amp: 1.0, lambda: 0.66, a0: 0.6, w: 0.03, p0: 0.0, pw: 0.22 },
  { amp: 0.78, lambda: 0.41, a0: 2.4, w: -0.045, p0: 1.7, pw: -0.27 },
  { amp: 0.46, lambda: 0.24, a0: 4.3, w: 0.06, p0: 3.1, pw: 0.34 },
] as const;
const DRIFT_X = 0.12;
const DRIFT_Y = -0.08;
/** readout normaliser: the ambient field's true maximum, so |F| ∈ [0, 1] never clips */
const READ_NORM = WAVES[0].amp + WAVES[1].amp + WAVES[2].amp + Math.hypot(DRIFT_X, DRIFT_Y);

/* ---------- intro + pulses ---------- */
const INTRO_DUR = 1.25; // s for the wave front to cross the whole field
const INTRO_BAND = 260; // px: width of the soft front
const PULSE_SPEED = 820; // px/s
const PULSE_WIDTH = 46; // px (gaussian sigma of the ring)
const PULSE_LIFE = 1.9; // s
const MAX_PULSES = 8;

/* ---------- the name's field ---------- */
/** distance-transform cell, px */
const CELL = 4;

type Field = ReturnType<typeof createField>;

function createField() {
  let W = 1;
  let H = 1;
  let n = 0;
  let gx = new Float32Array(0);
  let gy = new Float32Array(0);
  let gd = new Float32Array(0); // distance from the intro origin
  let maxD = 1;
  let buf: Float32Array[] = [];
  const cnt = new Int32Array(NB);

  let R0 = 160; // charge radius where |E| ≈ q
  let RV = 44; // violet radius
  let L = 1440; // flow length scale

  const zone = { cx: 0, cy: 0, ax: 0, ay: 0 };
  const charge = { x: 0, y: 0, q: 0.7, ready: false, mark: 1 };
  let lastInside = -1e9;
  let holdX = 0;
  let holdY = 0;
  let holdType = "mouse";

  const pulses: { x: number; y: number; t0: number; s: number }[] = [];

  /* the name's field: filings in the band around the letterforms */
  let canvasEl: HTMLCanvasElement | null = null;
  let nameEl: HTMLElement | null = null;
  let hn = 0; // filings
  let hx = new Float32Array(0);
  let hy = new Float32Array(0);
  let hnx = new Float32Array(0); // unit normal, away from the ink
  let hny = new Float32Array(0);
  let hw = new Float32Array(0); // closeness to the ink, 1 at the outline .. 0 at the band's edge
  let gw = 0; // distance grid (cells)
  let gh = 0;
  let gdist = new Float32Array(0); // px to the nearest ink, 0 inside
  let bandR = 80;
  let nameBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let halo = 0;
  let haloTarget = 0;
  let nameDirty = true;
  let now = 0;
  let reducedMode = false;

  let readTick = 0;
  let lastRead = "";

  // per-frame wave parameters
  const kx = new Float64Array(3);
  const ky = new Float64Array(3);
  const ph = new Float64Array(3);
  const vx = new Float64Array(3);
  const vy = new Float64Array(3);

  const updateWaves = (t: number) => {
    for (let i = 0; i < 3; i++) {
      const wv = WAVES[i];
      const a = wv.a0 + wv.w * t;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const k = (Math.PI * 2) / (wv.lambda * L);
      kx[i] = c * k;
      ky[i] = s * k;
      ph[i] = wv.p0 + wv.pw * t;
      // curl of a plane wave: velocity runs perpendicular to the wave vector
      vx[i] = wv.amp * s;
      vy[i] = -wv.amp * c;
    }
  };

  const idleAt = (t: number, out: { x: number; y: number }) => {
    out.x = zone.cx + zone.ax * (Math.sin(0.17 * t + 0.4) * 0.72 + Math.sin(0.41 * t + 2.0) * 0.28);
    out.y = zone.cy + zone.ay * Math.sin(0.23 * t + 1.1);
  };
  const idle = { x: 0, y: 0 };

  /**
   * Rasterise the name's letters (each [data-ch] span, at its laid-out place,
   * in its final weight), then a distance transform: for every cell outside
   * the ink, the nearest ink cell (dead reckoning, two passes). The vector to
   * that cell is the outline's normal; the filings are placed on a jittered
   * grid inside the band around the ink.
   */
  function buildName() {
    if (!nameDirty) return;
    nameDirty = false;
    hn = 0;
    if (!canvasEl || !nameEl || typeof document === "undefined") return;
    const spans = Array.from(nameEl.querySelectorAll<HTMLElement>("[data-ch]"));
    if (!spans.length) return;
    const cr = canvasEl.getBoundingClientRect();
    gw = Math.max(1, Math.ceil(W / CELL));
    gh = Math.max(1, Math.ceil(H / CELL));
    const off = document.createElement("canvas");
    off.width = gw;
    off.height = gh;
    const g = off.getContext("2d", { willReadFrequently: true });
    if (!g) return;
    const cs = getComputedStyle(spans[0]);
    const size = parseFloat(cs.fontSize) || 100;
    const lh = parseFloat(cs.lineHeight) || size;
    g.scale(1 / CELL, 1 / CELL);
    g.fillStyle = "#fff";
    g.textBaseline = "alphabetic";
    g.font = `500 ${size}px ${cs.fontFamily}`;
    const m = g.measureText("H");
    const asc = m.fontBoundingBoxAscent || size * 1.01;
    const desc = m.fontBoundingBoxDescent || size * 0.32;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const el of spans) {
      const ch = el.dataset.ch ?? "";
      if (!ch.trim()) continue;
      // layout box, not the (possibly transformed) visual box
      const r = el.getBoundingClientRect();
      const left = r.left - cr.left;
      const top = r.top - cr.top;
      const base = top + (lh - (asc + desc)) / 2 + asc;
      g.fillText(ch, left, base);
      x0 = Math.min(x0, left);
      x1 = Math.max(x1, left + r.width);
      y0 = Math.min(y0, base - asc * 0.8);
      y1 = Math.max(y1, base + desc * 0.8);
    }
    if (!Number.isFinite(x0)) return;
    bandR = Math.max(36, Math.min(110, size * 0.36));
    nameBox = { x0: x0 - bandR, y0: y0 - bandR, x1: x1 + bandR, y1: y1 + bandR };

    // dead-reckoning distance transform on the cell grid
    const data = g.getImageData(0, 0, gw, gh).data;
    const N = gw * gh;
    const sxA = new Int32Array(N);
    const syA = new Int32Array(N);
    const dA = new Float32Array(N);
    const FAR = 1e9;
    for (let i = 0; i < N; i++) {
      if (data[i * 4 + 3] > 110) {
        sxA[i] = i % gw;
        syA[i] = (i / gw) | 0;
        dA[i] = 0;
      } else {
        sxA[i] = -1;
        dA[i] = FAR;
      }
    }
    const relax = (i: number, j: number, x: number, y: number) => {
      if (sxA[j] < 0) return;
      const ddx = x - sxA[j];
      const ddy = y - syA[j];
      const d = ddx * ddx + ddy * ddy;
      if (d < dA[i]) {
        dA[i] = d;
        sxA[i] = sxA[j];
        syA[i] = syA[j];
      }
    };
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (x > 0) relax(i, i - 1, x, y);
        if (y > 0) {
          relax(i, i - gw, x, y);
          if (x > 0) relax(i, i - gw - 1, x, y);
          if (x < gw - 1) relax(i, i - gw + 1, x, y);
        }
      }
    }
    for (let y = gh - 1; y >= 0; y--) {
      for (let x = gw - 1; x >= 0; x--) {
        const i = y * gw + x;
        if (x < gw - 1) relax(i, i + 1, x, y);
        if (y < gh - 1) {
          relax(i, i + gw, x, y);
          if (x < gw - 1) relax(i, i + gw + 1, x, y);
          if (x > 0) relax(i, i + gw - 1, x, y);
        }
      }
    }
    gdist = new Float32Array(N);
    for (let i = 0; i < N; i++) gdist[i] = dA[i] >= FAR ? FAR : Math.sqrt(dA[i]) * CELL;

    // filings on a jittered grid inside the band
    const step = W < 768 ? 9 : 10.5;
    const cap = Math.ceil(((nameBox.x1 - nameBox.x0) * (nameBox.y1 - nameBox.y0)) / (step * step)) + 1;
    const ax = new Float32Array(cap);
    const ay = new Float32Array(cap);
    const anx = new Float32Array(cap);
    const any = new Float32Array(cap);
    const aw = new Float32Array(cap);
    let seed = 0x9e3779b9;
    const rnd = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 10000) / 10000;
    };
    let k = 0;
    for (let y = Math.max(0, nameBox.y0); y < Math.min(H, nameBox.y1); y += step) {
      for (let x = Math.max(0, nameBox.x0); x < Math.min(W, nameBox.x1); x += step) {
        const px = x + (rnd() - 0.5) * step * 0.8;
        const py = y + (rnd() - 0.5) * step * 0.8;
        const ci = ((py / CELL) | 0) * gw + ((px / CELL) | 0);
        if (ci < 0 || ci >= N) continue;
        const d = gdist[ci];
        if (d <= 1 || d >= bandR || sxA[ci] < 0) continue;
        const nx = px - (sxA[ci] + 0.5) * CELL;
        const ny = py - (syA[ci] + 0.5) * CELL;
        const nm = Math.sqrt(nx * nx + ny * ny) || 1;
        ax[k] = px;
        ay[k] = py;
        anx[k] = nx / nm;
        any[k] = ny / nm;
        aw[k] = 1 - d / bandR;
        k++;
        if (k >= cap) break;
      }
      if (k >= cap) break;
    }
    hn = k;
    hx = ax;
    hy = ay;
    hnx = anx;
    hny = any;
    hw = aw;
  }

  return {
    setup(
      s: CanvasSize,
      canvas: HTMLCanvasElement | null,
      originEl: HTMLElement | null,
      avoidEl: HTMLElement | null,
      reduced: boolean,
      name: HTMLElement | null = null,
      idleEl: HTMLElement | null = null,
    ) {
      nameEl = name;
      W = s.w;
      H = s.h;
      reducedMode = reduced;
      const phone = W < 768;
      // ~28px lattice on desktop, ~34px on phones, never more than ~2,400 segments
      const sp = Math.max(phone ? 34 : 28, Math.sqrt((W * H) / 2400));
      const cols = Math.max(1, Math.floor(W / sp));
      const rows = Math.max(1, Math.floor(H / sp));
      const ox = (W - (cols - 1) * sp) / 2;
      const oy = (H - (rows - 1) * sp) / 2;
      n = cols * rows;
      gx = new Float32Array(n);
      gy = new Float32Array(n);
      gd = new Float32Array(n);
      canvasEl = canvas;
      nameDirty = true;
      buildName();
      buf = Array.from({ length: NB }, () => new Float32Array((n + hn) * 4));

      // origin of the intro wave + the open area the idle charge wanders in
      let originX = W * 0.05;
      let originY = H * 0.78;
      let headTop = H * 0.45;
      const cr = canvas ? canvas.getBoundingClientRect() : null;
      if (cr && originEl) {
        const r = originEl.getBoundingClientRect();
        if (r.height > 0) {
          originX = r.left - cr.left;
          originY = r.bottom - cr.top;
          headTop = r.top - cr.top;
        }
      }

      maxD = 1;
      let i = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = ox + c * sp;
          const y = oy + r * sp;
          gx[i] = x;
          gy[i] = y;
          const d = Math.hypot(x - originX, y - originY);
          gd[i] = d;
          if (d > maxD) maxD = d;
          i++;
        }
      }

      L = phone ? Math.max(W * 1.8, 520) : Math.max(W, H);
      R0 = Math.min(170, Math.max(100, Math.min(W, H) * 0.2));
      RV = phone ? 52 : 44;

      // The idle charge wanders the open band between the header and the
      // headline, clear of the terminal: beside it on desktop, below it when the
      // band is tall (tablet portrait), anywhere across it on phones.
      const top = 72;
      const bottom = Math.max(top + 60, headTop - 28);
      let zx0 = W * 0.12;
      let zx1 = W * 0.88;
      let zy0 = top;
      const zy1 = bottom;
      if (cr && avoidEl) {
        const a = avoidEl.getBoundingClientRect();
        const aTop = a.top - cr.top;
        const aBottom = a.bottom - cr.top;
        if (a.height > 0 && aTop < bottom && aBottom > top) {
          if (bottom - (aBottom + 40) > 160) zy0 = aBottom + 40;
          else {
            zx0 = W * 0.08;
            zx1 = Math.max(zx0 + 80, a.left - cr.left - 64);
          }
        }
      }
      zone.cx = (zx0 + zx1) / 2;
      zone.ax = ((zx1 - zx0) / 2) * 0.82;
      zone.cy = (zy0 + zy1) / 2;
      zone.ay = ((zy1 - zy0) / 2) * 0.55;
      if (cr && idleEl) {
        // an explicit idle zone (the hero: the name itself, so the charge keeps
        // stirring the filings when nobody is pointing)
        const z = idleEl.getBoundingClientRect();
        if (z.width > 0 && z.height > 0) {
          zone.cx = z.left - cr.left + z.width / 2;
          zone.cy = z.top - cr.top + z.height / 2;
          zone.ax = (z.width / 2) * 0.86;
          zone.ay = (z.height / 2) * 0.42;
        }
      }

      if (!charge.ready) {
        idleAt(0, idle);
        charge.x = idle.x;
        charge.y = idle.y;
        charge.ready = true;
      }
    },

    /** Fire a ring pulse at canvas-local (x, y). */
    pulse(x: number, y: number, strength = 1) {
      if (reducedMode) return;
      if (pulses.length >= MAX_PULSES) pulses.shift();
      pulses.push({ x, y, t0: now, s: Math.min(1, Math.max(0, strength)) });
    },

    pulseAt(clientX: number, clientY: number, strength = 1) {
      if (!canvasEl) return;
      const r = canvasEl.getBoundingClientRect();
      this.pulse(clientX - r.left, clientY - r.top, strength);
    },

    setHalo(v: number) {
      haloTarget = Math.min(1, Math.max(0, v));
    },

    refreshName() {
      nameDirty = true;
      buildName();
      const need = (n + hn) * 4;
      if (buf.length && buf[0].length < need) buf = Array.from({ length: NB }, () => new Float32Array(need));
    },

    draw(f: Frame, readout: HTMLElement | null) {
      const { ctx, t, dt, pointer, reduced } = f;
      now = t;
      const T = reduced ? 0 : t;
      updateWaves(T);

      /* ---- the charge ---- */
      if (pointer.inside) {
        lastInside = t;
        holdX = pointer.x;
        holdY = pointer.y;
        holdType = pointer.type;
      }
      // a touch leaves the charge where the finger was for a moment
      const holdFor = holdType === "touch" ? 2.8 : 0.45;
      const attached = pointer.inside || t - lastInside < holdFor;
      let tx: number;
      let ty: number;
      let tq: number;
      if (attached) {
        tx = holdX;
        ty = holdY;
        tq = 1;
      } else {
        idleAt(T, idle);
        tx = idle.x;
        ty = idle.y;
        tq = 0.72;
      }
      const markTarget = pointer.inside && pointer.type === "mouse" ? 0 : 1;
      if (reduced) {
        charge.x = tx;
        charge.y = ty;
        charge.q = tq;
        charge.mark = markTarget;
      } else {
        const kp = 1 - Math.exp(-dt * (pointer.inside ? 15 : attached ? 6 : 1.3));
        charge.x += (tx - charge.x) * kp;
        charge.y += (ty - charge.y) * kp;
        charge.q += (tq - charge.q) * (1 - Math.exp(-dt * 3));
        charge.mark += (markTarget - charge.mark) * (1 - Math.exp(-dt * 8));
      }

      /* ---- pulses ---- */
      while (pulses.length && t - pulses[0].t0 > PULSE_LIFE) pulses.shift();
      const np = reduced ? 0 : pulses.length;

      /* ---- the name's hold on the field ---- */
      // settles in slowly, lets go fast
      halo = reduced ? haloTarget : halo + (haloTarget - halo) * (1 - Math.exp(-dt * (haloTarget < halo ? 11 : 2.4)));
      const haloOn = halo > 0.01 && hn > 0;

      /* ---- intro front ---- */
      const intro = !reduced && t < INTRO_DUR + 0.2;
      const front = (t / INTRO_DUR) * (maxD + INTRO_BAND);

      const cx = charge.x;
      const cy = charge.y;
      const q = charge.q;
      const qR02 = q * R0 * R0;
      const nearDen = 1 / (R0 * R0 * 0.36);
      const rv2 = RV * RV;
      const rvCore2 = RV * RV * 0.3;
      const violetOn = q > 0.3;

      const kx0 = kx[0], ky0 = ky[0], ph0 = ph[0], vx0 = vx[0], vy0 = vy[0];
      const kx1 = kx[1], ky1 = ky[1], ph1 = ph[1], vx1 = vx[1], vy1 = vy[1];
      const kx2 = kx[2], ky2 = ky[2], ph2 = ph[2], vx2 = vx[2], vy2 = vy[2];

      cnt.fill(0);
      for (let i = 0; i < n; i++) {
        const x = gx[i];
        const y = gy[i];

        // intro: segments appear (and spin into alignment) as the front passes
        let p = 1;
        if (intro) {
          p = (front - gd[i]) / INTRO_BAND;
          if (p <= 0) continue;
          if (p > 1) p = 1;
          else p = 1 - (1 - p) * (1 - p) * (1 - p);
        }

        // charge
        const dx = x - cx;
        const dy = y - cy;
        const r2 = dx * dx + dy * dy;
        if (r2 < 144) continue; // keep the charge's core clear

        // ambient flow
        let fx = DRIFT_X;
        let fy = DRIFT_Y;
        let c = Math.cos(kx0 * x + ky0 * y + ph0);
        fx += vx0 * c;
        fy += vy0 * c;
        c = Math.cos(kx1 * x + ky1 * y + ph1);
        fx += vx1 * c;
        fy += vy1 * c;
        c = Math.cos(kx2 * x + ky2 * y + ph2);
        fx += vx2 * c;
        fy += vy2 * c;

        const r = Math.sqrt(r2);
        const e = qR02 / (r2 + 196) / r;
        fx += e * dx;
        fy += e * dy;

        const m = Math.sqrt(fx * fx + fy * fy) + 1e-6;
        let ux = fx / m;
        let uy = fy / m;
        const near = q * Math.exp(-r2 * nearDen);

        // ring pulses
        let pa = 0;
        for (let k = 0; k < np; k++) {
          const P = pulses[k];
          const age = t - P.t0;
          const ddx = x - P.x;
          const ddy = y - P.y;
          const z = (Math.sqrt(ddx * ddx + ddy * ddy) - PULSE_SPEED * age) / PULSE_WIDTH;
          if (z > -3 && z < 3) {
            const life = 1 - age / PULSE_LIFE;
            pa += P.s * life * life * Math.exp(-z * z);
          }
        }
        if (pa > 1) pa = 1;

        // the coarse lattice gives way to the name's filings (and never draws over ink)
        let yieldA = 1;
        if (haloOn && x > nameBox.x0 && x < nameBox.x1 && y > nameBox.y0 && y < nameBox.y1) {
          const gi = ((y / CELL) | 0) * gw + ((x / CELL) | 0);
          const dd = gdist[gi];
          if (dd < bandR) {
            if (dd <= 0.5 && halo > 0.35) continue;
            const w = 1 - dd / bandR;
            yieldA = 1 - halo * (0.35 + 0.65 * w);
          }
        }

        const rot = (1 - p) * 1.7 + pa * 1.35;
        if (rot > 0.002) {
          const cr = Math.cos(rot);
          const sr = Math.sin(rot);
          const nx = ux * cr - uy * sr;
          uy = ux * sr + uy * cr;
          ux = nx;
        }

        // |F| → length + alpha (sigmoid-ish so streams read as streams)
        const s = (m * m) / (m * m + 0.55);
        let len = (6 + 12 * s + 5 * near + 7 * pa) * (0.3 + 0.7 * p);
        // never let a segment cross the charge's core
        const room = 2 * (r - 10);
        if (len > room) {
          if (room < 3) continue;
          len = room;
        }
        const alpha = (0.05 + 0.17 * s + 0.27 * near + 0.24 * pa) * p * yieldA;

        let b: number;
        if (violetOn && r2 < rv2) {
          b = r2 < rvCore2 ? BANDS : BANDS + 1;
        } else {
          if (alpha < 0.018) continue;
          b = ((alpha - A_MIN) / A_STEP) | 0;
          if (b < 0) b = 0;
          else if (b >= BANDS) b = BANDS - 1;
        }

        const hl = len * 0.5;
        const arr = buf[b];
        const o = cnt[b] * 4;
        arr[o] = x - ux * hl;
        arr[o + 1] = y - uy * hl;
        arr[o + 2] = x + ux * hl;
        arr[o + 3] = y + uy * hl;
        cnt[b]++;
      }

      /* ---- the name's filings: tangent to the letterforms ---- */
      if (haloOn) {
        // a band of light sweeps along the name, every ~8s
        const span = nameBox.x1 - nameBox.x0;
        const sweepX = nameBox.x0 - 0.25 * span + (((T * 0.13) % 1.5) / 1.5) * span * 1.5;
        const sweepK = 1 / (2 * 130 * 130);
        const chargeK = 1 / (2 * 150 * 150);
        for (let k = 0; k < hn; k++) {
          const x = hx[k];
          const y = hy[k];
          // ambient flow at the filing (decides which way along the outline it points)
          let fx = DRIFT_X;
          let fy = DRIFT_Y;
          let c = Math.cos(kx0 * x + ky0 * y + ph0);
          fx += vx0 * c;
          fy += vy0 * c;
          c = Math.cos(kx1 * x + ky1 * y + ph1);
          fx += vx1 * c;
          fy += vy1 * c;
          c = Math.cos(kx2 * x + ky2 * y + ph2);
          fx += vx2 * c;
          fy += vy2 * c;
          const dx = x - cx;
          const dy = y - cy;
          const r2 = dx * dx + dy * dy;
          if (r2 < 144) continue;
          const rr = Math.sqrt(r2);
          const e = qR02 / (r2 + 196) / rr;
          fx += e * dx;
          fy += e * dy;
          const m = Math.sqrt(fx * fx + fy * fy) + 1e-6;

          let tx = -hny[k];
          let ty = hnx[k];
          if (tx * fx + ty * fy < 0) {
            tx = -tx;
            ty = -ty;
          }
          const w = hw[k];
          const ww = w * w;
          // at the outline the filing follows the letter; further out the flow wins
          let ux = tx * ww + (fx / m) * (1 - ww);
          let uy = ty * ww + (fy / m) * (1 - ww);
          const um = Math.sqrt(ux * ux + uy * uy) + 1e-6;
          ux /= um;
          uy /= um;

          let pa = 0;
          for (let q2 = 0; q2 < np; q2++) {
            const P = pulses[q2];
            const age = t - P.t0;
            const ddx = x - P.x;
            const ddy = y - P.y;
            const z = (Math.sqrt(ddx * ddx + ddy * ddy) - PULSE_SPEED * age) / PULSE_WIDTH;
            if (z > -3 && z < 3) {
              const life = 1 - age / PULSE_LIFE;
              pa += P.s * life * life * Math.exp(-z * z);
            }
          }
          if (pa > 1) pa = 1;
          if (pa > 0.002) {
            const rot = pa * 1.5;
            const cr2 = Math.cos(rot);
            const sr2 = Math.sin(rot);
            const nx = ux * cr2 - uy * sr2;
            uy = ux * sr2 + uy * cr2;
            ux = nx;
          }

          const sx = x - sweepX;
          const sweep = Math.exp(-sx * sx * sweepK);
          const lit = q * Math.exp(-r2 * chargeK);
          const alpha = halo * (0.03 + 0.3 * ww + 0.3 * sweep * w + 0.38 * lit * w + 0.3 * pa);
          if (alpha < 0.018) continue;
          let b: number;
          if (lit * w > 0.62) b = BANDS + 1;
          else {
            b = ((alpha - A_MIN) / A_STEP) | 0;
            if (b < 0) b = 0;
            else if (b >= BANDS) b = BANDS - 1;
          }
          const hl = (2.6 + 4.2 * w + 3 * pa) * (0.6 + 0.4 * halo);
          const arr = buf[b];
          const o = cnt[b] * 4;
          arr[o] = x - ux * hl;
          arr[o + 1] = y - uy * hl;
          arr[o + 2] = x + ux * hl;
          arr[o + 3] = y + uy * hl;
          cnt[b]++;
        }
      }

      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = "butt";
      for (let b = 0; b < NB; b++) {
        const count = cnt[b];
        if (!count) continue;
        const arr = buf[b];
        ctx.lineWidth = b >= BANDS ? 1.25 : 1;
        ctx.strokeStyle = b < BANDS ? BAND_STYLE[b] : VIOLET_STYLE[b - BANDS];
        ctx.beginPath();
        for (let j = 0; j < count; j++) {
          const o = j * 4;
          ctx.moveTo(arr[o], arr[o + 1]);
          ctx.lineTo(arr[o + 2], arr[o + 3]);
        }
        ctx.stroke();
      }

      // the charge itself, when no mouse cursor is sitting on it
      const introA = intro ? Math.min(1, Math.max(0, (t - 0.5) / 0.6)) : 1;
      const markA = charge.mark * introA;
      if (markA > 0.02) {
        ctx.fillStyle = `rgba(${VIOLET_HI},${(0.95 * markA).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, 2.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${VIOLET},${(0.45 * markA).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      /* ---- live readout: ambient |F| at the probe (≈15 Hz) ---- */
      if (readout && (reduced || (readTick++ & 3) === 0)) {
        const px = attached ? holdX : cx;
        const py = attached ? holdY : cy;
        let ax = DRIFT_X;
        let ay = DRIFT_Y;
        let c = Math.cos(kx0 * px + ky0 * py + ph0);
        ax += vx0 * c;
        ay += vy0 * c;
        c = Math.cos(kx1 * px + ky1 * py + ph1);
        ax += vx1 * c;
        ay += vy1 * c;
        c = Math.cos(kx2 * px + ky2 * py + ph2);
        ax += vx2 * c;
        ay += vy2 * c;
        const mag = Math.min(1, Math.sqrt(ax * ax + ay * ay) / READ_NORM);
        const nx = Math.min(1, Math.max(0, px / W));
        const ny = Math.min(1, Math.max(0, 1 - py / H)); // y up, like a plot
        const text = `|F| = ${mag.toFixed(3)}  (x ${nx.toFixed(2)}, y ${ny.toFixed(2)})`;
        if (text !== lastRead) {
          lastRead = text;
          readout.textContent = text;
        }
      }
    },
  };
}

export default function VectorField({
  className = "",
  hostRef,
  originRef,
  avoidRef,
  readoutRef,
  nameRef,
  idleRef,
  apiRef,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<Field | null>(null);

  const getField = () => {
    if (!fieldRef.current) fieldRef.current = createField();
    return fieldRef.current;
  };

  // hand the hero an imperative handle (pulses, the name's hold, rebuilds)
  useEffect(() => {
    if (!apiRef) return;
    const f = getField();
    apiRef.current = {
      pulseAt: (x, y, s) => f.pulseAt(x, y, s),
      setHalo: (v) => f.setHalo(v),
      refreshName: () => f.refreshName(),
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef]);

  // The whole hero is the field's domain: re-dispatch pointer events that land
  // on overlay content to the canvas, and turn touch taps into pulses.
  useEffect(() => {
    const host = hostRef?.current;
    const canvas = wrapRef.current?.querySelector("canvas");
    if (!host || !canvas) return;

    const forward = (type: string, e: PointerEvent) => {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          isPrimary: e.isPrimary,
          buttons: e.buttons,
          bubbles: false,
        }),
      );
    };
    const isControl = (el: EventTarget | null) =>
      el instanceof Element && !!el.closest("a, button, input, select, textarea, [role='button']");

    let lastDownType = "mouse";
    let last: PointerEvent | null = null;
    let inside = false;
    const onEnter = () => {
      inside = true;
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      inside = true;
      if (e.target !== canvas) forward("pointermove", e);
    };
    const onDown = (e: PointerEvent) => {
      lastDownType = e.pointerType;
      if (e.target !== canvas && !isControl(e.target)) forward("pointerdown", e);
    };
    const onCancel = (e: PointerEvent) => {
      if (e.target !== canvas) forward("pointerleave", e);
    };
    const onLeave = (e: PointerEvent) => {
      inside = false;
      forward("pointerleave", e);
    };
    // a resting mouse stays the charge while the page scrolls under it
    const onScroll = () => {
      if (inside && last && last.pointerType === "mouse") forward("pointermove", last);
    };
    // touch: pulse on a tap (click), not on every scroll that starts here
    const onClick = (e: MouseEvent) => {
      if (lastDownType !== "touch" || isControl(e.target)) return;
      const r = canvas.getBoundingClientRect();
      getField().pulse(e.clientX - r.left, e.clientY - r.top);
    };

    host.addEventListener("pointerenter", onEnter, { passive: true });
    host.addEventListener("pointermove", onMove, { passive: true });
    host.addEventListener("pointerdown", onDown, { passive: true });
    host.addEventListener("pointercancel", onCancel, { passive: true });
    host.addEventListener("pointerleave", onLeave, { passive: true });
    host.addEventListener("click", onClick, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointercancel", onCancel);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("click", onClick);
      window.removeEventListener("scroll", onScroll);
    };
  }, [hostRef]);

  const setup = (s: CanvasSize & { pointer: Pointer; reduced: boolean }) => {
    getField().setup(
      s,
      wrapRef.current?.querySelector("canvas") ?? null,
      originRef?.current ?? null,
      avoidRef?.current ?? null,
      s.reduced,
      nameRef?.current ?? null,
      idleRef?.current ?? null,
    );
  };
  const draw = (f: Frame) => {
    getField().draw(f, readoutRef?.current ?? null);
  };
  const onPointerDown = (p: Pointer) => {
    // mouse / pen pulse immediately; touch pulses on tap (see the click handler)
    if (p.type !== "touch") getField().pulse(p.x, p.y);
  };

  return (
    <div ref={wrapRef} className={className}>
      <Canvas2D
        className="absolute inset-0 h-full w-full"
        setup={setup}
        draw={draw}
        onPointerDown={onPointerDown}
        dprCap={1.75}
        cursor="crosshair"
      />
    </div>
  );
}

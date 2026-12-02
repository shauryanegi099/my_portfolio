/**
 * FIG. 5: the gateway's vanishing-point field (pure simulation + drawing).
 *
 * One-point perspective. Every point keeps a fixed lateral offset `o`
 * (px at depth 1) while its depth z grows, and projects to
 *
 *     screen = vp + (o − cam) / z
 *
 * so the field recedes into the vanishing point `vp`: near points travel
 * faster than far ones (real parallax, not a flat zoom), shrink, dim, and die
 * at Z_FAR, at a fraction of the radius they were born at. Births are uniform
 * over the canvas at a near depth and fade in, so the density never pops.
 * `cam` is a small pointer-driven camera offset: near points shift more than
 * far ones, the vanishing point itself does not move.
 *
 * pull: 0 = quiet drift, 1 = the link is hovered / focused, > 1 = overdrive
 * after a click (the power-cycle transition is closing over it). It scales the
 * depth speed and the streak length; at rest a streak is a dot, pulled it is a
 * short motion line aimed at the vanishing point. Fast attack, long settle.
 *
 * Batched: paper points by (width class × 6 alpha bands), violet by
 * (width class × 3 bands): ≤ 27 stroke() calls a frame, ≤ 700 points.
 * Reduced motion: one still frame, a long exposure (streaks frozen mid-pull).
 */
import type { CanvasSize, Frame } from "@/components/ui/Canvas2D";

const PAPER = "236,235,230"; // --color-paper
const VIOLET = "182,171,255"; // --color-violet-hi (legible on ink at small sizes)

const Z_BIRTH = 1.6;
const Z_BIRTH_JITTER = 1.4;
const Z_FAR = 22;
/** depth units after birth over which a point fades in */
const FADE_IN = 0.9;
/** depth units per second: quiet drift, and what a full pull adds */
const V_IDLE = 0.16;
const V_PULL = 1.5;
/** streak length in depth units: at rest a short radial dash (the field points
 *  at its vanishing point even in a still frame), pulled a motion line */
const TRAIL_IDLE = 0.028;
const TRAIL_PULL = 0.2;
const TRAIL_STILL = 0.07;

const WIDTHS = [0.8, 1.2, 1.7];
const BANDS = 6;
const VBANDS = 3;
const A_MAX = 0.74;
const VIOLET_SHARE = 0.07;
/** px: fade band along the canvas edges (and the birth margin) */
const EDGE = 72;

const NBP = WIDTHS.length * BANDS;
const NBV = WIDTHS.length * VBANDS;
const STYLES = [
  ...WIDTHS.flatMap(() =>
    Array.from({ length: BANDS }, (_, b) => `rgba(${PAPER},${(((b + 0.5) / BANDS) * A_MAX).toFixed(3)})`),
  ),
  ...WIDTHS.flatMap(() =>
    Array.from({ length: VBANDS }, (_, b) => `rgba(${VIOLET},${(((b + 0.5) / VBANDS) * 0.85).toFixed(3)})`),
  ),
];
const BAND_WIDTH = [
  ...WIDTHS.flatMap((w) => Array.from({ length: BANDS }, () => w)),
  ...WIDTHS.flatMap((w) => Array.from({ length: VBANDS }, () => w)),
];

function mulberry32(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export type Vanishing = ReturnType<typeof createVanishing>;

export function createVanishing(seed = 0x5a17) {
  let rnd = mulberry32(seed);
  let n = 0;
  let OX = new Float32Array(0);
  let OY = new Float32Array(0);
  let Z = new Float32Array(0);
  let BIRTH = new Float32Array(0);
  let GAIN = new Float32Array(0);
  let SIZE = new Float32Array(0);
  let TONE = new Uint8Array(0);
  let buf: Float32Array[] = [];
  const cnt = new Int32Array(NBP + NBV);

  let W = 0;
  let H = 0;
  let vpx = 0;
  let vpy = 0;
  let camX = 0;
  let camY = 0;
  let camTX = 0;
  let camTY = 0;
  let pull = 0;
  let target = 0;

  let readTick = 0;
  let lastRead = "";

  /** Born uniformly over the canvas (+ margin) at depth z, as seen from here. */
  const birth = (i: number, z: number) => {
    const sx = -EDGE + rnd() * (W + 2 * EDGE);
    const sy = -EDGE + rnd() * (H + 2 * EDGE);
    OX[i] = (sx - vpx) * z + camX;
    OY[i] = (sy - vpy) * z + camY;
    Z[i] = z;
    BIRTH[i] = z;
  };

  const populate = (count: number) => {
    rnd = mulberry32(seed); // same field on every visit and every resize
    n = count;
    OX = new Float32Array(n);
    OY = new Float32Array(n);
    Z = new Float32Array(n);
    BIRTH = new Float32Array(n);
    GAIN = new Float32Array(n);
    SIZE = new Float32Array(n);
    TONE = new Uint8Array(n);
    buf = Array.from({ length: NBP + NBV }, () => new Float32Array(n * 4));
    for (let i = 0; i < n; i++) {
      GAIN[i] = 0.55 + rnd() * 0.45;
      SIZE[i] = 0.7 + rnd() * 0.6;
      TONE[i] = rnd() < VIOLET_SHARE ? 1 : 0;
      birth(i, Z_BIRTH + rnd() * Z_BIRTH_JITTER);
      // start mid-life so the field is already in steady state
      Z[i] = BIRTH[i] + rnd() * (Z_FAR - BIRTH[i]);
    }
  };

  return {
    setup(s: CanvasSize, vp: { x: number; y: number }) {
      const resized = Math.abs(s.w - W) > 1 || Math.abs(s.h - H) > 1;
      W = s.w;
      H = s.h;
      vpx = vp.x;
      vpy = vp.y;
      if (!resized && n) return;
      const phone = W < 768;
      const want = Math.round(Math.min(phone ? 320 : 700, Math.max(160, (W * H) / (phone ? 1050 : 1800))));
      populate(want);
    },

    /** Base vanishing point in canvas px (without the magnetic offset). */
    setVanishingPoint(x: number, y: number) {
      vpx = x;
      vpy = y;
    },

    setPull(v: number) {
      target = v;
    },

    /** Pointer in -1..1 viewport space; 0,0 recentres the camera. */
    setCamera(nx: number, ny: number) {
      camTX = nx * 38;
      camTY = ny * 26;
    },

    /** dz/dt right now (depth units per second): the figure's readout. */
    speed() {
      return V_IDLE + V_PULL * pull;
    },

    draw(f: Frame, magX: number, magY: number, readout: HTMLElement | null) {
      const { ctx, dt, reduced } = f;
      ctx.clearRect(0, 0, W, H);
      if (!n) return;

      if (reduced) {
        pull = target;
      } else {
        // fast attack, long settle
        const k = target > pull ? 6.5 : 1.4;
        pull += (target - pull) * (1 - Math.exp(-k * dt));
        const kc = 1 - Math.exp(-2.6 * dt);
        camX += (camTX - camX) * kc;
        camY += (camTY - camY) * kc;
      }

      const v = V_IDLE + V_PULL * pull;
      const step = reduced ? 0 : v * dt;
      const trail = reduced ? TRAIL_STILL + TRAIL_PULL * Math.min(pull, 1) : TRAIL_IDLE + TRAIL_PULL * pull;
      const glow = 1.15 + 0.45 * Math.min(pull, 1.6);
      const cx = vpx + magX;
      const cy = vpy + magY;

      cnt.fill(0);
      for (let i = 0; i < n; i++) {
        let z = Z[i] + step;
        if (z >= Z_FAR) {
          birth(i, Z_BIRTH + rnd() * Z_BIRTH_JITTER);
          z = Z[i];
        }
        Z[i] = z;

        const dx = OX[i] - camX;
        const dy = OY[i] - camY;
        const x = cx + dx / z;
        const y = cy + dy / z;
        if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;

        const life = smooth(0, FADE_IN, z - BIRTH[i]) * (1 - smooth(Z_FAR * 0.45, Z_FAR, z));
        const depth = Math.pow(Z_BIRTH / z, 0.32);
        const edge = smooth(0, EDGE, Math.min(x, W - x)) * smooth(0, EDGE, Math.min(y, H - y));
        const a = Math.min(0.999, GAIN[i] * life * depth * edge * glow);
        if (a < 0.03) continue;

        // the tail sits where the point was a moment ago: nearer, so further out
        const zt = Math.max(z - trail, 0.4);
        const tx = cx + dx / zt;
        const ty = cy + dy / zt;

        const w = SIZE[i] * Math.min(2.2, Math.max(0.55, 2 * Math.pow(Z_BIRTH / z, 0.75)));
        const wc = w < 1 ? 0 : w < 1.5 ? 1 : 2;
        const b = TONE[i] ? NBP + wc * VBANDS + ((a * VBANDS) | 0) : wc * BANDS + ((a * BANDS) | 0);
        const o = cnt[b] * 4;
        const arr = buf[b];
        arr[o] = tx;
        arr[o + 1] = ty;
        arr[o + 2] = x;
        arr[o + 3] = y;
        cnt[b]++;
      }

      ctx.lineCap = "round";
      for (let b = 0; b < NBP + NBV; b++) {
        const c = cnt[b];
        if (!c) continue;
        const arr = buf[b];
        ctx.lineWidth = BAND_WIDTH[b];
        ctx.strokeStyle = STYLES[b];
        ctx.beginPath();
        for (let j = 0; j < c; j++) {
          const o = j * 4;
          const x0 = arr[o];
          const y0 = arr[o + 1];
          let x1 = arr[o + 2];
          const y1 = arr[o + 3];
          // keep a hair of length so the round caps always draw a dot
          if (Math.abs(x1 - x0) + Math.abs(y1 - y0) < 0.2) x1 += 0.2;
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
        }
        ctx.stroke();
      }

      // live readout, ~10 Hz, only when it changes (no React state)
      if (readout && (reduced || readTick++ % 6 === 0)) {
        const text = `dz/dt = ${v.toFixed(3)}  (vp ${(cx / W).toFixed(2)}, ${(cy / H).toFixed(2)})`;
        if (text !== lastRead) {
          lastRead = text;
          readout.textContent = text;
        }
      }
    },
  };
}

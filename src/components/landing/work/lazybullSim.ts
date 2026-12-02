/**
 * FIG. 3 engine: draws the GBM ensemble (./gbm) onto a <Canvas2D>.
 *
 *   ┌ plot ─────────────────────────────────────────┐┌ marginal ┐
 *   │ 56 sampled paths (paper, low alpha)            ││ histogram│
 *   │ 5th / 95th percentile band (violet edges)      ││ of S(t)  │
 *   │ mean path (paper)                              ││          │
 *   └────────────────────────────────────────────────┘└──────────┘
 *
 * Phases: idle (axes + S₀, waiting to be scrolled to) → sweep (the first
 * simulation runs left to right; the marginal histogram diffuses live) →
 * live (every few seconds a handful of drawn paths are re-simulated: the old
 * ones fade while the new ones draw across). Hover / touch / arrow keys place
 * a time cursor: the marginal shows that cross-section and the readout prints
 * t, mean, p5, p95 (all computed from the 512-path ensemble).
 *
 * Cost: the ensemble (~7ms) is only simulated when the sweep starts; one
 * offscreen static layer (grid, ticks); ~8 strokes per frame; no repaint at
 * all while nothing changes (the canvas keeps its last frame). No React
 * state: readouts are direct DOM writes.
 */
import type { CanvasSize, Frame } from "@/components/ui/Canvas2D";
import { createEnsemble, gbmDomain, GBM, type Ensemble } from "./gbm";
import { clamp01, glide, monoFont, PANEL, PAPER, rgba, VIOLET, VIOLET_HI, VIOLET_LO } from "./canvas";

export type LazybullReadout = {
  t: HTMLElement | null;
  mean: HTMLElement | null;
  p5: HTMLElement | null;
  p95: HTMLElement | null;
  status: HTMLElement | null;
};

const SWEEP = 2.8; // s: the first simulation, 0 → T
const BREATH_FIRST = 2.4; // s of stillness after the sweep before the first re-simulation
const BREATH_EVERY = 3.8; // s between re-simulations
const BREATH_N = 4; // paths re-simulated each time
const BREATH_DRAW = 1.25; // s for a new path to draw across
const BREATH_FADE = 1.0; // s for the replaced path to fade out
const BREATH_SETTLE = 1.1; // s for a new path's fresh ink to settle to the ensemble tone
const HOLD_TOUCH = 2.6; // s a touch-placed cursor stays after the finger lifts
const MAX_BINS = 32;
const PATH_A = 0.13;

const { steps, shown, paths, T: HORIZON, S0 } = GBM;
const STRIDE = steps + 1;
const { lo: LO, hi: HI } = gbmDomain();

const pad3 = (n: number) => String(n).padStart(3, "0");

/** t-axis ticks (desktop, phone) and their labels */
const TICKS = [
  [0, 0.25, 0.5, 0.75, 1],
  [0, 0.5, 1],
] as const;
const tickLabel = (tt: number) => (tt === 0 ? "0" : tt === 1 ? "T" : tt.toFixed(2));

export type LazybullSim = ReturnType<typeof createLazybullSim>;

export function createLazybullSim() {
  /* the ensemble + displayed statistics, created on first need */
  let ens: Ensemble | null = null;
  let data = new Float32Array(0);
  const dMean = new Float32Array(STRIDE);
  const dP5 = new Float32Array(STRIDE);
  const dP95 = new Float32Array(STRIDE);
  const E = () => {
    if (!ens) {
      ens = createEnsemble();
      data = ens.data;
      dMean.set(ens.mean);
      dP5.set(ens.p5);
      dP95.set(ens.p95);
      refStale = true;
    }
    return ens;
  };

  /* layout (CSS px) */
  let W = 1;
  let H = 1;
  let dpr = 1;
  let phone = false;
  let L = 0;
  let R = 1;
  let TOP = 0;
  let B = 1;
  let HL = 0;
  let HR = 1;
  let ys = 1;
  let bins = 30;
  let refCount = 1;
  let refStale = true;
  const xs = new Float32Array(STRIDE);
  const yOf = (v: number) => B - (v - LO) * ys;

  let layer: HTMLCanvasElement | null = null;
  let staticStale = true;

  /* marginal histogram: target counts + displayed (eased) counts */
  const histT = new Float32Array(MAX_BINS);
  const histD = new Float32Array(MAX_BINS);
  let histK = -1;
  let histStale = true;
  let histSnap = true;

  /* phases */
  let phase: "idle" | "sweep" | "live" = "idle";
  let startReq = false;
  let rerunReq = false;
  let runs = 1;
  let t0 = 0;
  let nextBreath = 0;

  /* re-simulation ("breathing") */
  const breathIds: number[] = [];
  const backup = new Float32Array(BREATH_N * STRIDE);
  let breathing = false;
  let breathT0 = 0;

  /* cursor */
  let lastInside = -1e9;
  let holdX = 0;
  let holdY = 0;
  let holdType = "mouse";
  let kbdK: number | null = null;

  /* change detection */
  let dirty = true;
  let lastSig = "";
  let lastText = { t: "", mean: "", p5: "", p95: "", status: "" };

  const buildStatic = () => {
    staticStale = false;
    if (typeof document === "undefined") return;
    if (!layer) layer = document.createElement("canvas");
    layer.width = Math.round(W * dpr);
    layer.height = Math.round(H * dpr);
    const g = layer.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.font = monoFont(phone ? 9.5 : 10);
    g.textBaseline = "middle";
    g.lineWidth = 1;

    // horizontal grid + S ticks (S₀ gets a dashed reference instead of a rule)
    const step = phone ? 50 : 25;
    for (let v = Math.ceil(LO / step) * step; v <= HI + 1e-6; v += step) {
      const y = Math.round(yOf(v)) + 0.5;
      if (v !== S0) {
        g.strokeStyle = rgba(PAPER, 0.05);
        g.beginPath();
        g.moveTo(L, y);
        g.lineTo(R, y);
        g.stroke();
      }
      g.fillStyle = rgba(PAPER, v === S0 ? 0.62 : 0.34);
      g.textAlign = "right";
      g.fillText(String(v), L - 9, y);
    }
    {
      const y = Math.round(yOf(S0)) + 0.5;
      g.setLineDash([2, 4]);
      g.strokeStyle = rgba(PAPER, 0.16);
      g.beginPath();
      g.moveTo(L, y);
      g.lineTo(R, y);
      g.stroke();
      g.setLineDash([]);
    }

    // vertical grid + t ticks
    g.textAlign = "center";
    for (const tt of TICKS[phone ? 1 : 0]) {
      const x = Math.round(L + tt * (R - L)) + 0.5;
      if (tt > 0) {
        g.strokeStyle = rgba(PAPER, tt === 1 ? 0.1 : 0.04);
        g.beginPath();
        g.moveTo(x, TOP);
        g.lineTo(x, B);
        g.stroke();
      }
      g.strokeStyle = rgba(PAPER, 0.22);
      g.beginPath();
      g.moveTo(x, B);
      g.lineTo(x, B + 4);
      g.stroke();
      g.fillStyle = rgba(PAPER, 0.34);
      g.fillText(tickLabel(tt), x, B + 15);
    }

    // axes + titles
    g.strokeStyle = rgba(PAPER, 0.18);
    g.beginPath();
    g.moveTo(L + 0.5, TOP - 6);
    g.lineTo(L + 0.5, B + 0.5);
    g.lineTo(R, B + 0.5);
    g.stroke();
    g.fillStyle = rgba(PAPER, 0.5);
    g.textAlign = "right";
    g.fillText("S", L - 9, TOP - 16);

    // marginal strip: baseline + sample count
    g.strokeStyle = rgba(PAPER, 0.18);
    g.beginPath();
    g.moveTo(HL + 0.5, TOP - 6);
    g.lineTo(HL + 0.5, B + 0.5);
    g.stroke();
    g.fillStyle = rgba(PAPER, 0.34);
    g.textAlign = "left";
    g.fillText(`n ${paths}`, HL + 6, TOP - 16);
  };

  const startBreath = (t: number) => {
    const e = E();
    breathIds.length = 0;
    while (breathIds.length < BREATH_N) {
      const id = e.pick(shown);
      if (!breathIds.includes(id)) breathIds.push(id);
    }
    e.resample(breathIds, backup);
    breathing = true;
    breathT0 = t;
    histStale = true;
  };

  /** path rows [o, o + kEnd] of `src` as one subpath (kEnd may be fractional) */
  const tracePath = (ctx: CanvasRenderingContext2D, src: Float32Array, o: number, kEnd: number) => {
    const kInt = Math.floor(kEnd);
    ctx.moveTo(xs[0], yOf(src[o]));
    for (let k = 1; k <= kInt; k++) ctx.lineTo(xs[k], yOf(src[o + k]));
    const f = kEnd - kInt;
    if (f > 0.001 && kInt < steps) {
      const a = src[o + kInt];
      ctx.lineTo(xs[kInt] + (xs[kInt + 1] - xs[kInt]) * f, yOf(a + (src[o + kInt + 1] - a) * f));
    }
  };

  const statAt = (arr: Float32Array, kEnd: number) => {
    const kInt = Math.floor(kEnd);
    const f = kEnd - kInt;
    return kInt < steps ? arr[kInt] + (arr[kInt + 1] - arr[kInt]) * f : arr[steps];
  };
  const xAt = (kEnd: number) => {
    const kInt = Math.floor(kEnd);
    return kInt < steps ? xs[kInt] + (xs[kInt + 1] - xs[kInt]) * (kEnd - kInt) : xs[steps];
  };

  const write = (el: HTMLElement | null, key: keyof typeof lastText, text: string) => {
    if (!el || lastText[key] === text) return;
    lastText[key] = text;
    el.textContent = text;
  };

  return {
    /** begin the first simulation (called when the figure is scrolled to) */
    start() {
      if (phase === "idle") startReq = true;
    },

    /** re-run the whole simulation with fresh draws (click / Enter) */
    rerun() {
      if (phase !== "idle") rerunReq = true;
      dirty = true;
    },

    /** a touch the browser took over for scrolling never leaves a cursor behind */
    releaseTouch() {
      lastInside = -1e9;
      dirty = true;
    },

    /** rebuild the static layer (e.g. once Geist Mono has loaded) */
    invalidateStatic() {
      staticStale = true;
      dirty = true;
    },

    setup(s: CanvasSize) {
      W = s.w;
      H = s.h;
      dpr = s.dpr;
      phone = W < 560;
      const histW = phone ? 50 : Math.min(96, Math.max(64, W * 0.11));
      L = phone ? 40 : 50;
      TOP = phone ? 92 : 100;
      B = H - (phone ? 84 : 66);
      HR = W - (phone ? 14 : 20);
      HL = HR - histW;
      R = HL - (phone ? 16 : 24);
      ys = (B - TOP) / (HI - LO);
      for (let k = 0; k < STRIDE; k++) xs[k] = L + (k / steps) * (R - L);
      bins = phone ? 22 : Math.max(20, Math.min(MAX_BINS, Math.round((B - TOP) / 13)));
      refStale = true;
      histStale = true;
      histSnap = true;
      staticStale = true;
      dirty = true;
      lastText = { t: "", mean: "", p5: "", p95: "", status: "" };
    },

    /** keyboard time cursor; returns a sentence for a polite live region */
    key(action: "left" | "right" | "home" | "end" | "clear"): string {
      if (action === "clear" || phase === "idle") {
        kbdK = null;
        dirty = true;
        return "";
      }
      const e = E();
      const stepK = Math.round(steps / 20); // Δt = 0.05
      const cur = kbdK ?? steps;
      let k = action === "left" ? cur - stepK : action === "right" ? cur + stepK : action === "home" ? 0 : steps;
      k = Math.max(0, Math.min(steps, k));
      kbdK = k;
      dirty = true;
      return `t ${((k / steps) * HORIZON).toFixed(2)}: mean ${e.mean[k].toFixed(1)}, 5th percentile ${e.p5[k].toFixed(1)}, 95th percentile ${e.p95[k].toFixed(1)}. Synthetic.`;
    },

    draw(f: Frame, out: LazybullReadout) {
      const { ctx, t, dt, pointer, reduced } = f;

      /* ---- phase clock ---- */
      if (reduced) {
        if (phase !== "live") {
          phase = "live";
          dirty = true;
        }
      } else if (startReq && phase === "idle") {
        startReq = false;
        phase = "sweep";
        t0 = t;
      }
      if (rerunReq) {
        // a new run: every path re-drawn from the next seed; the band barely moves
        rerunReq = false;
        runs++;
        ens = createEnsemble({ ...GBM, seed: (GBM.seed + runs * 0x9e3779b9) >>> 0 });
        data = ens.data;
        dMean.set(ens.mean);
        dP5.set(ens.p5);
        dP95.set(ens.p95);
        refStale = true;
        histStale = true;
        breathing = false;
        phase = reduced ? "live" : "sweep";
        t0 = t;
      }
      const live = phase !== "idle";
      const e = live ? E() : null;
      if (e && refStale) {
        // bar widths are relative to the terminal distribution's peak
        e.histogram(steps, histT.subarray(0, bins));
        let mx = 1;
        for (let b = 0; b < bins; b++) mx = Math.max(mx, histT[b]);
        refCount = mx * 1.12;
        refStale = false;
        histStale = true;
      }

      let kRev: number = steps;
      if (phase === "idle") kRev = 0;
      else if (phase === "sweep") {
        const p = (t - t0) / SWEEP;
        if (p >= 1) {
          phase = "live";
          nextBreath = t + BREATH_FIRST;
          histStale = true;
        } else kRev = steps * (1 - Math.pow(1 - p, 1.7));
      }

      /* ---- breathing: re-simulate a few of the drawn paths ---- */
      if (!reduced && phase === "live" && t >= nextBreath) {
        startBreath(t);
        nextBreath = t + BREATH_EVERY;
      }
      const bAge = t - breathT0;
      if (breathing && bAge > BREATH_DRAW + BREATH_SETTLE) breathing = false;

      /* ---- time cursor: keyboard, else pointer (touch lingers) ---- */
      if (pointer.inside) {
        lastInside = t;
        holdX = pointer.x;
        holdY = pointer.y;
        holdType = pointer.type;
      }
      const attached = pointer.inside || (holdType === "touch" && t - lastInside < HOLD_TOUCH);
      const kLimit = Math.floor(kRev);
      let cursor = false;
      let fromPointer = false;
      let kc = 0;
      if (kbdK !== null && live) {
        cursor = true;
        kc = Math.min(kbdK, kLimit);
      } else if (attached && live && holdX >= L - 24 && holdY >= TOP - 30 && holdY <= B + 24) {
        cursor = true;
        fromPointer = true;
        kc = Math.min(kLimit, Math.round(clamp01((holdX - L) / (R - L)) * steps));
      }

      let anim = phase === "sweep" || breathing;

      /* ---- statistics ease toward the ensemble's ---- */
      if (e) {
        const ks = reduced ? 1 : 1 - Math.exp(-dt * 3.2);
        let maxD = 0;
        for (let k = 0; k < STRIDE; k++) {
          const a = e.mean[k] - dMean[k];
          const b = e.p5[k] - dP5[k];
          const c = e.p95[k] - dP95[k];
          dMean[k] += a * ks;
          dP5[k] += b * ks;
          dP95[k] += c * ks;
          const m = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
          if (m > maxD) maxD = m;
        }
        if (maxD > 0.01) anim = true;

        /* ---- marginal histogram at the current t ---- */
        const kh = cursor ? kc : phase === "sweep" ? kLimit : steps;
        if (kh !== histK || histStale) {
          e.histogram(kh, histT.subarray(0, bins));
          histK = kh;
          histStale = false;
        }
        const kH = reduced || histSnap ? 1 : 1 - Math.exp(-dt * 11);
        histSnap = false;
        let hMove = 0;
        for (let b = 0; b < bins; b++) {
          const d = histT[b] - histD[b];
          histD[b] += d * kH;
          if (Math.abs(d) > hMove) hMove = Math.abs(d);
        }
        if (hMove > 0.06) anim = true;
      }

      /* ---- the drawn path nearest the pointer at the cursor ---- */
      let near = -1;
      if (cursor && fromPointer && holdX <= R + 4) {
        const target = LO + (B - holdY) / ys;
        let best = Infinity;
        for (let i = 0; i < shown; i++) {
          if (breathing && breathIds.includes(i)) continue;
          const d = Math.abs(data[i * STRIDE + kc] - target);
          if (d < best) {
            best = d;
            near = i;
          }
        }
      }

      /* ---- readouts (DOM) ---- */
      if (!live) {
        write(out.t, "t", "—");
        write(out.mean, "mean", "—");
        write(out.p5, "p5", "—");
        write(out.p95, "p95", "—");
        write(out.status, "status", `${paths} paths · queued`);
      } else {
        const kr = cursor ? kc : phase === "sweep" ? kLimit : steps;
        write(out.t, "t", ((kr / steps) * HORIZON).toFixed(2));
        write(out.mean, "mean", dMean[kr].toFixed(1));
        write(out.p5, "p5", dP5[kr].toFixed(1));
        write(out.p95, "p95", dP95[kr].toFixed(1));
        write(
          out.status,
          "status",
          phase === "sweep"
            ? `${phone ? "" : runs > 1 ? `run ${runs} · ` : "simulating · "}step ${pad3(kLimit)}/${steps}`
            : phone
              ? `${paths} paths${runs > 1 ? ` · run ${runs}` : ""}`
              : `${paths} paths · ${shown} drawn${runs > 1 ? ` · run ${runs}` : ""}`,
        );
      }

      /* ---- skip the paint when nothing visible changed ---- */
      const sig = `${phase}|${cursor ? kc : -1}|${near}`;
      if (!dirty && !anim && sig === lastSig) return;
      dirty = false;
      lastSig = sig;
      if (staticStale) buildStatic();

      /* ============================ paint ============================ */
      ctx.clearRect(0, 0, W, H);
      if (layer) ctx.drawImage(layer, 0, 0, W, H);

      const y0 = yOf(S0);
      if (!live) {
        // waiting at the origin
        ctx.fillStyle = rgba(PAPER, 0.9);
        ctx.beginPath();
        ctx.arc(xs[0], y0, 2.5, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(L + 1, TOP - 8, R - L + 2, B - TOP + 8);
      ctx.clip();

      // percentile band (fill)
      {
        const kInt = Math.floor(kRev);
        ctx.beginPath();
        ctx.moveTo(xs[0], yOf(dP95[0]));
        for (let k = 1; k <= kInt; k++) ctx.lineTo(xs[k], yOf(dP95[k]));
        if (kRev > kInt) {
          ctx.lineTo(xAt(kRev), yOf(statAt(dP95, kRev)));
          ctx.lineTo(xAt(kRev), yOf(statAt(dP5, kRev)));
        }
        for (let k = kInt; k >= 0; k--) ctx.lineTo(xs[k], yOf(dP5[k]));
        ctx.closePath();
        ctx.fillStyle = rgba(VIOLET, 0.065);
        ctx.fill();
      }

      // the ensemble: steady paths in one stroke
      ctx.lineWidth = 1;
      ctx.lineJoin = "round";
      ctx.strokeStyle = rgba(PAPER, PATH_A);
      ctx.beginPath();
      for (let i = 0; i < shown; i++) {
        if (breathing && breathIds.includes(i)) continue;
        tracePath(ctx, data, i * STRIDE, kRev);
      }
      ctx.stroke();

      if (breathing) {
        // replaced paths fade out…
        const fo = 1 - clamp01(bAge / BREATH_FADE);
        if (fo > 0) {
          ctx.strokeStyle = rgba(PAPER, PATH_A * fo);
          ctx.beginPath();
          for (let j = 0; j < breathIds.length; j++) tracePath(ctx, backup, j * STRIDE, steps);
          ctx.stroke();
        }
        // …while their re-simulations draw across in fresh ink, then settle
        const kNew = steps * glide(bAge / BREATH_DRAW);
        const ink = 1 - clamp01((bAge - BREATH_DRAW * 0.6) / BREATH_SETTLE);
        ctx.strokeStyle = rgba(PAPER, PATH_A + (0.5 - PATH_A) * ink);
        ctx.beginPath();
        for (const id of breathIds) tracePath(ctx, data, id * STRIDE, kNew);
        ctx.stroke();
      }

      // the path under the pointer
      if (near >= 0) {
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = rgba(PAPER, 0.72);
        ctx.beginPath();
        tracePath(ctx, data, near * STRIDE, kRev);
        ctx.stroke();
      }

      // percentile edges, then the mean on top
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = rgba(VIOLET, 0.9);
      ctx.beginPath();
      tracePath(ctx, dP95, 0, kRev);
      tracePath(ctx, dP5, 0, kRev);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = rgba(PAPER, 0.92);
      ctx.beginPath();
      tracePath(ctx, dMean, 0, kRev);
      ctx.stroke();
      ctx.restore();

      // origin
      ctx.fillStyle = rgba(PAPER, 0.95);
      ctx.beginPath();
      ctx.arc(xs[0], y0, 2.25, 0, Math.PI * 2);
      ctx.fill();

      // the simulation front while sweeping
      if (phase === "sweep") {
        const kInt = Math.floor(kRev);
        const fr = kRev - kInt;
        const xf = xAt(kRev);
        ctx.strokeStyle = rgba(PAPER, 0.14);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(xf) + 0.5, TOP - 6);
        ctx.lineTo(Math.round(xf) + 0.5, B);
        ctx.stroke();
        ctx.fillStyle = rgba(PAPER, 0.55);
        ctx.beginPath();
        for (let i = 0; i < shown; i++) {
          const o = i * STRIDE;
          const a = data[o + kInt];
          const yy = yOf(kInt < steps ? a + (data[o + kInt + 1] - a) * fr : a);
          if (yy < TOP - 6 || yy > B) continue;
          ctx.rect(xf - 1, yy - 1, 2, 2);
        }
        ctx.fill();
        ctx.fillStyle = rgba(VIOLET_HI, 1);
        ctx.beginPath();
        ctx.arc(xf, yOf(statAt(dP95, kRev)), 2.25, 0, Math.PI * 2);
        ctx.arc(xf, yOf(statAt(dP5, kRev)), 2.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(PAPER, 1);
        ctx.beginPath();
        ctx.arc(xf, yOf(statAt(dMean, kRev)), 2.75, 0, Math.PI * 2);
        ctx.fill();
      }

      /* ---- marginal histogram (rotated: S runs up the same axis) ---- */
      const kS = cursor ? kc : phase === "sweep" ? kRev : steps;
      const mS = statAt(dMean, kS);
      const p5S = statAt(dP5, kS);
      const p95S = statAt(dP95, kS);
      const bw = (HI - LO) / bins;
      const span = HR - HL - 2;
      // bars are relative to this cross-section's own peak (never clipped), with
      // a floor at the terminal peak so a wide, flat late distribution stays short
      let peak = refCount;
      for (let b = 0; b < bins; b++) if (histD[b] * 1.08 > peak) peak = histD[b] * 1.08;
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (let b = 0; b < bins; b++) {
          const v0 = LO + b * bw;
          const mid = v0 + bw / 2;
          const inBand = mid >= p5S && mid <= p95S;
          if ((pass === 1) !== inBand) continue;
          const w = (histD[b] / peak) * span;
          if (w < 0.5) continue;
          const yTop = yOf(v0 + bw) + 0.75;
          const yBot = yOf(v0) - 0.75;
          ctx.rect(HL + 1.5, yTop, w, Math.max(0.5, yBot - yTop));
        }
        ctx.fillStyle = pass === 1 ? rgba(VIOLET, 0.58) : rgba(VIOLET_LO, 1);
        ctx.fill();
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(VIOLET_HI, 0.85);
      ctx.beginPath();
      for (const v of [p5S, p95S]) {
        const yy = Math.round(yOf(v)) + 0.5;
        ctx.moveTo(HL - 4, yy);
        ctx.lineTo(HR, yy);
      }
      ctx.stroke();
      ctx.strokeStyle = rgba(PAPER, 0.9);
      ctx.beginPath();
      {
        const yy = Math.round(yOf(mS)) + 0.5;
        ctx.moveTo(HL - 4, yy);
        ctx.lineTo(HR, yy);
      }
      ctx.stroke();

      /* ---- time cursor ---- */
      if (cursor) {
        const x = Math.round(xs[kc]) + 0.5;
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(PAPER, 0.34);
        ctx.beginPath();
        ctx.moveTo(x, TOP - 6);
        ctx.lineTo(x, B);
        ctx.stroke();

        // reading lines: the cross-section → the marginal
        const ym = Math.round(yOf(dMean[kc])) + 0.5;
        const y5 = Math.round(yOf(dP5[kc])) + 0.5;
        const y95 = Math.round(yOf(dP95[kc])) + 0.5;
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = rgba(PAPER, 0.3);
        ctx.beginPath();
        ctx.moveTo(x, ym);
        ctx.lineTo(HL - 4, ym);
        ctx.stroke();
        ctx.strokeStyle = rgba(VIOLET, 0.5);
        ctx.beginPath();
        ctx.moveTo(x, y5);
        ctx.lineTo(HL - 4, y5);
        ctx.moveTo(x, y95);
        ctx.lineTo(HL - 4, y95);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = rgba(VIOLET_HI, 1);
        ctx.beginPath();
        ctx.arc(x, y5, 2.5, 0, Math.PI * 2);
        ctx.arc(x, y95, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(PAPER, 1);
        ctx.beginPath();
        ctx.arc(x, ym, 3, 0, Math.PI * 2);
        ctx.fill();
        if (near >= 0) {
          ctx.strokeStyle = rgba(PAPER, 0.85);
          ctx.beginPath();
          ctx.arc(x, yOf(data[near * STRIDE + kc]), 3.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // t tag on the axis, knocked out of the tick row (any tick label it
        // touches is swallowed whole, never left half-visible)
        const label = `t ${((kc / steps) * HORIZON).toFixed(2)}`;
        ctx.font = monoFont(phone ? 9.5 : 10);
        const tw = ctx.measureText(label).width + 10;
        const tx = Math.min(Math.max(x - tw / 2, L - 6), R + 12 - tw);
        let ka = tx;
        let kb = tx + tw;
        for (const tt of TICKS[phone ? 1 : 0]) {
          const xt = L + tt * (R - L);
          const half = ctx.measureText(tickLabel(tt)).width / 2 + 2;
          if (xt + half > ka && xt - half < kb) {
            ka = Math.min(ka, xt - half);
            kb = Math.max(kb, xt + half);
          }
        }
        ctx.fillStyle = PANEL;
        ctx.fillRect(ka, B + 6, kb - ka, 18);
        ctx.fillStyle = rgba(PAPER, 0.95);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(label, tx + 5, B + 15);
      }
    },
  };
}

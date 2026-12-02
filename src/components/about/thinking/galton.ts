/**
 * Plate 02.5 — a Galton board.
 *
 * Twelve rows of pegs. Every ball makes twelve independent 50/50 decisions,
 * so its bin is k ~ Binomial(12, ½): P(k) = C(12, k) / 2¹². The bins fill
 * up, and the empirical histogram converges to the normal density
 * 𝒩(μ = 6, σ² = 3) drawn in violet (de Moivre–Laplace). μ and σ in the
 * readout are computed from the actual bins, not from the theory.
 *
 * The vertical scale adapts as n grows: early balls stack as chips, later the
 * chips compress into a histogram. Click / tap releases a burst of 40.
 */
import type { CanvasSize, Frame, Pointer } from "@/components/ui/Canvas2D";
import { RGB, clamp, createTouchTap, damp, formatInt, monoFont, mulberry32, rgba, smoothstep } from "./viz";

const ROWS = 12;
const BINS = ROWS + 1;
const MU = ROWS / 2;
const SIGMA = Math.sqrt(ROWS / 4);
const PDF_PEAK = 1 / (SIGMA * Math.sqrt(2 * Math.PI));
const PMF_PEAK = 924 / 4096; // C(12, 6) / 2^12
const MAX = 420; // balls in flight
const HOP = 0.085; // seconds per peg row
const TRICKLE = 4; // balls per second once the board has filled
const POUR = 200; // released when the plate first runs
const POUR_RATE = 42;
const BURST = 40;
const BURST_RATE = 80;
const STATIC_N = 1024; // reduced motion: a finished experiment
const SEED = 0x6a1f;

export function createGaltonViz() {
  let W = 1;
  let H = 1;
  let ok = false;
  let x0 = 0;
  let binW = 40;
  let rowH = 30;
  let yEmit = 0;
  let yPeg0 = 0;
  let yBinTop = 0;
  let yBase = 0;
  let pegR = 2;
  let ballR = 3;
  let chipMax = 6;
  let gravity = 1;

  const counts = new Int32Array(BINS);
  let n = 0;

  const bOn = new Uint8Array(MAX);
  const bPhase = new Int8Array(MAX); // 0 emitter → first peg, 1 peg → peg, 2 last peg → bin
  const bRow = new Int8Array(MAX);
  const bK = new Int8Array(MAX);
  const bS = new Float32Array(MAX);
  const bDur = new Float32Array(MAX);
  const bAx = new Float32Array(MAX);
  const bAy = new Float32Array(MAX);
  const bBx = new Float32Array(MAX);
  const bBy = new Float32Array(MAX);
  let inFlight = 0;

  const pegHeat = new Float32Array((ROWS * (ROWS + 1)) / 2);
  const binFlash = new Float32Array(BINS);
  let ppb = 6; // px per ball (smoothed)
  let pending = 0;
  let rate = 0;
  let acc = 0;
  let trickleAcc = 0;
  let poured = false;
  let active = false;
  let reduced = false;
  let rng = mulberry32(SEED);
  let ctxRef: CanvasRenderingContext2D | null = null;

  let elN: HTMLElement | null = null;
  let elS: HTMLElement | null = null;
  let shownN = -1;
  let shownS = "";

  const pegX = (r: number, j: number) => x0 + (j - r / 2) * binW;
  const pegY = (r: number) => yPeg0 + r * rowH;
  const binX = (b: number) => x0 + (b - MU) * binW;
  const pegIdx = (r: number, j: number) => (r * (r + 1)) / 2 + j;

  function stats() {
    if (n < 1) return { mean: NaN, sd: NaN };
    let s = 0;
    for (let b = 0; b < BINS; b++) s += b * counts[b];
    const mean = s / n;
    let v = 0;
    for (let b = 0; b < BINS; b++) v += (b - mean) * (b - mean) * counts[b];
    return { mean, sd: Math.sqrt(v / n) };
  }

  function targetPpb() {
    let maxC = 0;
    for (let b = 0; b < BINS; b++) if (counts[b] > maxC) maxC = counts[b];
    const binsH = yBase - yBinTop;
    return Math.min(chipMax, (binsH * 0.86) / Math.max(1, n * PMF_PEAK, maxC));
  }

  function sampleInstant(count: number, r: () => number) {
    for (let i = 0; i < count; i++) {
      let k = 0;
      for (let j = 0; j < ROWS; j++) if (r() < 0.5) k++;
      counts[k]++;
      n++;
    }
  }

  function release(): boolean {
    if (inFlight >= MAX) return false;
    let i = 0;
    while (bOn[i]) i++;
    bOn[i] = 1;
    inFlight++;
    bPhase[i] = 0;
    bRow[i] = 0;
    bK[i] = 0;
    bS[i] = 0;
    bDur[i] = 0.2 + rng() * 0.05;
    bAx[i] = x0 + (rng() - 0.5) * ballR;
    bAy[i] = yEmit;
    bBx[i] = pegX(0, 0);
    bBy[i] = pegY(0) - pegR - ballR;
    return true;
  }

  /** the ball sits on peg (r, k): it hits it and goes left or right, 50/50 */
  function hit(i: number, r: number, k: number) {
    pegHeat[pegIdx(r, k)] = 1;
    const nk = k + (rng() < 0.5 ? 0 : 1);
    bAx[i] = pegX(r, k);
    bAy[i] = pegY(r) - pegR - ballR;
    bS[i] = 0;
    if (r < ROWS - 1) {
      bPhase[i] = 1;
      bRow[i] = r + 1;
      bK[i] = nk;
      bBx[i] = pegX(r + 1, nk);
      bBy[i] = pegY(r + 1) - pegR - ballR;
      bDur[i] = HOP * (0.92 + rng() * 0.16);
    } else {
      bPhase[i] = 2;
      bK[i] = nk;
      bBx[i] = binX(nk);
      const top = yBase - counts[nk] * ppb - ballR;
      bDur[i] = Math.sqrt((2 * Math.max(12, top - bAy[i])) / gravity);
    }
  }

  function land(i: number) {
    const b = bK[i];
    counts[b]++;
    n++;
    binFlash[b] = 1;
    bOn[i] = 0;
    inFlight--;
  }

  function advance(i: number) {
    const ph = bPhase[i];
    if (ph === 2) land(i);
    else if (ph === 0) hit(i, 0, 0);
    else hit(i, bRow[i], bK[i]);
  }

  // ball position output (no per-ball allocation in the render loop)
  let outX = 0;
  let outY = 0;
  function ballPos(i: number) {
    const s = Math.min(1, bS[i]);
    const ax = bAx[i];
    const ay = bAy[i];
    const bx = bBx[i];
    const ph = bPhase[i];
    if (ph === 0) {
      // free fall from the emitter onto the first peg
      outX = ax + (bx - ax) * s;
      outY = ay + (bBy[i] - ay) * s * s;
    } else if (ph === 1) {
      // a small bounce off the peg, then gravity takes over
      const e = 1 - (1 - s) * (1 - s);
      outX = ax + (bx - ax) * e;
      outY = ay - rowH * 0.42 * 4 * s * (1 - s) + (bBy[i] - ay) * s * s;
    } else {
      // off the last peg, sideways into the bin, onto the top of its stack
      const by = yBase - counts[bK[i]] * ppb - ballR;
      const u = Math.min(1, s / 0.4);
      const e = 1 - (1 - u) * (1 - u);
      outX = ax + (bx - ax) * e;
      outY = ay - rowH * 0.5 * 4 * u * (1 - u) * (1 - s) + (by - ay) * s * s;
    }
  }

  function update(dt: number) {
    if (active) {
      if (!poured) {
        poured = true;
        pending += POUR;
        rate = Math.max(rate, POUR_RATE);
      }
      if (pending > 0) {
        acc += dt * rate;
        while (acc >= 1 && pending > 0) {
          if (!release()) {
            acc = 0;
            break;
          }
          pending--;
          acc -= 1;
        }
        if (pending <= 0) {
          pending = 0;
          rate = 0;
          acc = 0;
        }
      } else {
        trickleAcc += dt * TRICKLE;
        while (trickleAcc >= 1) {
          release();
          trickleAcc -= 1;
        }
      }
    }

    for (let i = 0; i < MAX; i++) {
      if (!bOn[i]) continue;
      bS[i] += dt / bDur[i];
      let guard = 0;
      while (bOn[i] && bS[i] >= 1 && guard++ < 3) {
        const over = (bS[i] - 1) * bDur[i];
        advance(i);
        if (bOn[i]) bS[i] = over / bDur[i];
      }
    }

    const kp = Math.exp(-dt * 5);
    for (let p = 0; p < pegHeat.length; p++) pegHeat[p] *= kp;
    const kb = Math.exp(-dt * 2.6);
    for (let b = 0; b < BINS; b++) binFlash[b] *= kb;
    ppb += (targetPpb() - ppb) * damp(dt, 3.2);
  }

  function render(ctx: CanvasRenderingContext2D) {
    ctx.clearRect(0, 0, W, H);
    if (!ok) return;
    const left = x0 - (MU + 0.5) * binW;
    const right = x0 + (MU + 0.5) * binW;
    ctx.lineWidth = 1;

    // bins
    ctx.beginPath();
    for (let b = 0; b <= BINS; b++) {
      const xx = Math.round(left + b * binW) + 0.5;
      ctx.moveTo(xx, yBinTop);
      ctx.lineTo(xx, yBase);
    }
    ctx.strokeStyle = rgba(RGB.paper, 0.08);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left - 8, Math.round(yBase) + 0.5);
    ctx.lineTo(right + 8, Math.round(yBase) + 0.5);
    ctx.strokeStyle = rgba(RGB.paper, 0.26);
    ctx.stroke();

    // histogram: chips while there is room, a solid histogram once n is large
    const gap = Math.max(2, Math.round(binW * 0.12));
    const wB = binW - gap * 2;
    const chip = smoothstep(2.4, 3.6, ppb);
    if (chip < 1) {
      ctx.beginPath();
      for (let b = 0; b < BINS; b++) {
        const hgt = counts[b] * ppb;
        if (hgt > 0.2) ctx.rect(left + b * binW + gap, yBase - hgt, wB, hgt);
      }
      ctx.fillStyle = rgba(RGB.paper, 0.14 * (1 - chip));
      ctx.fill();
      ctx.beginPath();
      for (let b = 0; b < BINS; b++) {
        if (!counts[b]) continue;
        const yt = Math.round(yBase - counts[b] * ppb) + 0.5;
        ctx.moveTo(left + b * binW + gap, yt);
        ctx.lineTo(left + b * binW + gap + wB, yt);
      }
      ctx.strokeStyle = rgba(RGB.paper, 0.72 * (1 - chip));
      ctx.stroke();
    }
    if (chip > 0) {
      ctx.beginPath();
      const ch = Math.max(1, ppb - 1);
      for (let b = 0; b < BINS; b++) {
        const xl = left + b * binW + gap;
        for (let m = 0; m < counts[b]; m++) ctx.rect(xl, yBase - (m + 1) * ppb, wB, ch);
      }
      ctx.fillStyle = rgba(RGB.paper, 0.36 * chip);
      ctx.fill();
    }
    for (let b = 0; b < BINS; b++) {
      const fl = binFlash[b];
      if (fl < 0.04 || !counts[b]) continue;
      ctx.fillStyle = rgba(RGB.violet, fl * 0.95);
      ctx.fillRect(left + b * binW + gap, yBase - counts[b] * ppb, wB, Math.max(2, ppb - (chip > 0.5 ? 1 : 0)));
    }

    // 𝒩(μ, σ²) scaled to the sample: n · φ((x − μ) / σ) / σ, one bin = one unit
    if (n > 0) {
      ctx.beginPath();
      const steps = 120;
      for (let s = 0; s <= steps; s++) {
        const xb = -0.5 + (s / steps) * BINS;
        const z = (xb - MU) / SIGMA;
        const yy = yBase - n * PDF_PEAK * Math.exp(-0.5 * z * z) * ppb;
        const xx = x0 + (xb - MU) * binW;
        if (s === 0) ctx.moveTo(xx, yy);
        else ctx.lineTo(xx, yy);
      }
      ctx.strokeStyle = rgba(RGB.violet, 0.95 * smoothstep(0, 24, n));
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    // pegs (the ones just hit flash violet)
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      const py = pegY(r);
      for (let j = 0; j <= r; j++) {
        if (pegHeat[pegIdx(r, j)] > 0.2) continue;
        const px = pegX(r, j);
        ctx.moveTo(px + pegR, py);
        ctx.arc(px, py, pegR, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = rgba(RGB.paper, 0.46);
    ctx.fill();
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      const py = pegY(r);
      for (let j = 0; j <= r; j++) {
        if (pegHeat[pegIdx(r, j)] <= 0.2) continue;
        const px = pegX(r, j);
        ctx.moveTo(px + pegR + 0.6, py);
        ctx.arc(px, py, pegR + 0.6, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = rgba(RGB.violet, 1);
    ctx.fill();

    // emitter
    {
      const fy = yEmit + ballR * 0.5;
      const fw = binW * 0.85;
      ctx.beginPath();
      ctx.moveTo(x0 - fw, fy - rowH * 0.7);
      ctx.lineTo(x0 - ballR * 1.7, fy);
      ctx.moveTo(x0 + fw, fy - rowH * 0.7);
      ctx.lineTo(x0 + ballR * 1.7, fy);
      ctx.strokeStyle = rgba(RGB.paper, 0.34);
      ctx.stroke();
    }

    // balls in flight
    if (inFlight > 0) {
      ctx.beginPath();
      for (let i = 0; i < MAX; i++) {
        if (!bOn[i]) continue;
        ballPos(i);
        ctx.moveTo(outX + ballR, outY);
        ctx.arc(outX, outY, ballR, 0, Math.PI * 2);
      }
      ctx.fillStyle = rgba(RGB.paper, 0.96);
      ctx.fill();
    }

    // k axis + the sample's μ ± σ
    ctx.font = monoFont(10);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = rgba(RGB.mute, 1);
    const every = binW < 21 ? 2 : 1;
    for (let b = 0; b < BINS; b += every) ctx.fillText(String(b), binX(b), yBase + 8);
    const { mean, sd } = stats();
    if (n >= 2 && sd > 0) {
      const yb = Math.round(yBase + 29) + 0.5;
      const xm = x0 + (mean - MU) * binW;
      const xs = sd * binW;
      ctx.beginPath();
      ctx.moveTo(xm - xs, yb);
      ctx.lineTo(xm + xs, yb);
      ctx.moveTo(xm - xs, yb - 3);
      ctx.lineTo(xm - xs, yb + 3);
      ctx.moveTo(xm + xs, yb - 3);
      ctx.lineTo(xm + xs, yb + 3);
      ctx.moveTo(xm, yb - 5);
      ctx.lineTo(xm, yb + 5);
      ctx.strokeStyle = rgba(RGB.violet, 0.9);
      ctx.stroke();
    }
    ctx.textAlign = "start";
    hud(mean, sd);
  }

  function hud(mean: number, sd: number) {
    if (elN && n !== shownN) {
      elN.textContent = `n = ${formatInt(n)}`;
      shownN = n;
    }
    if (elS) {
      const s = n > 0 ? `μ ≈ ${mean.toFixed(2)} · σ ≈ ${sd.toFixed(2)}` : "μ ≈ – · σ ≈ –";
      if (s !== shownS) {
        elS.textContent = s;
        shownS = s;
      }
    }
  }

  function kick() {
    if (!ctxRef || (active && !reduced)) return;
    if (reduced) ppb = targetPpb();
    render(ctxRef);
  }

  function burst() {
    if (!ok) return;
    if (reduced) {
      // no motion: the 40 outcomes land at once
      sampleInstant(BURST, rng);
      kick();
      return;
    }
    pending += BURST;
    rate = Math.max(rate, BURST_RATE);
  }

  function setup(s: CanvasSize & { reduced: boolean }) {
    ctxRef = s.ctx;
    W = s.w;
    H = s.h;
    reduced = s.reduced;
    ok = s.w > 140 && s.h > 220;
    if (!ok) return;
    const top = 64;
    const bottom = 46;
    binW = Math.min(44, (W * 0.88) / BINS);
    const avail = H - top - bottom;
    rowH = Math.min(binW * 0.8, (avail * 0.47) / (ROWS + 1));
    x0 = W / 2;
    yEmit = top + rowH * 0.2;
    yPeg0 = yEmit + rowH * 1.35;
    yBinTop = pegY(ROWS - 1) + rowH * 0.95;
    yBase = H - bottom;
    pegR = clamp(binW * 0.055, 1.4, 2.2);
    ballR = clamp(binW * 0.095, 2.1, 3.4);
    chipMax = clamp((yBase - yBinTop) / 22, 3, 7);
    gravity = (2 * rowH) / (HOP * HOP);
    bOn.fill(0);
    inFlight = 0;
    if (reduced && n === 0) sampleInstant(STATIC_N, mulberry32(SEED ^ 0x55));
    ppb = targetPpb();
    shownN = -1;
    shownS = "";
  }

  function draw(f: Frame) {
    ctxRef = f.ctx;
    W = f.w;
    H = f.h;
    if (!ok) {
      f.ctx.clearRect(0, 0, W, H);
      return;
    }
    if (!f.reduced) update(f.dt);
    render(f.ctx);
  }

  return {
    setup,
    draw,
    setActive(v: boolean) {
      active = v;
    },
    burst,
    onDown(p: Pointer) {
      if (p.type === "touch") return;
      burst();
    },
    tap: createTouchTap(() => burst()),
    reset() {
      if (!ok) return;
      counts.fill(0);
      n = 0;
      bOn.fill(0);
      inFlight = 0;
      pending = 0;
      rate = 0;
      acc = 0;
      binFlash.fill(0);
      pegHeat.fill(0);
      rng = mulberry32(SEED);
      if (reduced) sampleInstant(STATIC_N, mulberry32(SEED ^ 0x55));
      poured = false;
      ppb = targetPpb();
      kick();
    },
    bindN(el: HTMLElement | null) {
      elN = el;
      shownN = -1;
    },
    bindS(el: HTMLElement | null) {
      elS = el;
      shownS = "";
    },
  };
}

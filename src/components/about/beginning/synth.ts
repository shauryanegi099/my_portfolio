/**
 * Synthetic data for the t₃ chart pane. Seeded and deterministic.
 * Nothing here is market data or a result: a geometric-Brownian "history"
 * and a fan of simulated futures from its last point.
 */
import type { Frame } from "@/components/ui/Canvas2D";

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(rng: () => number) {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export type Fan = {
  hist: Float32Array;
  paths: Float32Array[];
  p5: Float32Array;
  p95: Float32Array;
  mean: Float32Array;
  lo: number;
  hi: number;
};

const H = 132; // history points
const M = 44; // simulated paths drawn (a sample of the run)
const N = 58; // steps per simulated path

export function makeFan(seed: number): Fan {
  const rng = mulberry32(seed * 7919 + 17);
  const mu = 0.07;
  const sigma = 0.34;
  const dt = 1 / 252;
  const drift = (mu - 0.5 * sigma * sigma) * dt;
  const vol = sigma * Math.sqrt(dt);

  // history uses its own stream so a resample keeps the past fixed
  const hrng = mulberry32(1234567);
  const hist = new Float32Array(H);
  let s = 100;
  for (let i = 0; i < H; i++) {
    hist[i] = s;
    s *= Math.exp(drift + vol * randn(hrng));
  }
  const s0 = hist[H - 1];

  const paths: Float32Array[] = [];
  for (let p = 0; p < M; p++) {
    const arr = new Float32Array(N);
    let v = s0;
    for (let j = 0; j < N; j++) {
      arr[j] = v;
      v *= Math.exp(drift + vol * randn(rng));
    }
    paths.push(arr);
  }

  const p5 = new Float32Array(N);
  const p95 = new Float32Array(N);
  const mean = new Float32Array(N);
  const col = new Float32Array(M);
  for (let j = 0; j < N; j++) {
    let sum = 0;
    for (let p = 0; p < M; p++) {
      col[p] = paths[p][j];
      sum += col[p];
    }
    col.sort();
    p5[j] = col[Math.floor(0.05 * (M - 1))];
    p95[j] = col[Math.ceil(0.95 * (M - 1))];
    mean[j] = sum / M;
  }

  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < H; i++) {
    lo = Math.min(lo, hist[i]);
    hi = Math.max(hi, hist[i]);
  }
  for (const arr of paths) {
    for (let j = 0; j < N; j++) {
      lo = Math.min(lo, arr[j]);
      hi = Math.max(hi, arr[j]);
    }
  }
  const pad = (hi - lo) * 0.08;
  return { hist, paths, p5, p95, mean, lo: lo - pad, hi: hi + pad };
}

export type ChartState = {
  /** 0..1 how much of the history line is drawn */
  reveal: number;
  /** 0..1 simulation progress (paths completed) */
  sim: number;
  /** false = draw nothing (pane hidden) */
  visible: boolean;
  seed: number;
  fan: Fan | null;
  /** -1 idle, -2 "start on next frame", otherwise canvas time of a replay start */
  replayAt: number;
};

export const makeChartState = (reveal = 1, sim = 1): ChartState => ({
  reveal,
  sim,
  visible: true,
  seed: 1,
  fan: null,
  replayAt: -1,
});

/** Fraction of the plot width given to history (the rest is simulated). */
export const NOW_X = 0.62;

/** Seconds a resample takes to re-simulate the fan (the terminal matches it). */
export const REPLAY_S = 1.25;

export function drawChart(f: Frame, s: ChartState) {
  const { ctx, w, h, t, reduced } = f;
  ctx.clearRect(0, 0, w, h);
  if (!s.visible || w < 8 || h < 8) return;
  if (!s.fan) s.fan = makeFan(s.seed);
  const fan = s.fan;

  let sim = s.sim;
  if (s.replayAt === -2) s.replayAt = t;
  if (s.replayAt >= 0) {
    const p = reduced ? 1 : Math.min(1, (t - s.replayAt) / REPLAY_S);
    sim = Math.min(sim, p);
    if (p >= 1) s.replayAt = -1;
  }

  const padL = 6;
  const padR = 10;
  const padT = 10;
  const padB = 22;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const xNow = padL + pw * NOW_X;
  const Y = (v: number) => padT + (1 - (v - fan.lo) / (fan.hi - fan.lo)) * ph;

  // grid: four quiet rules
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(236,235,230,0.05)";
  ctx.beginPath();
  for (let i = 0; i <= 3; i++) {
    const y = Math.round(padT + (ph * i) / 3) + 0.5;
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
  }
  ctx.stroke();

  // "now" divider
  ctx.save();
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = "rgba(236,235,230,0.2)";
  ctx.beginPath();
  ctx.moveTo(Math.round(xNow) + 0.5, padT);
  ctx.lineTo(Math.round(xNow) + 0.5, padT + ph);
  ctx.stroke();
  ctx.restore();

  // history
  const reveal = Math.max(0, Math.min(1, s.reveal));
  const hx = (i: number) => padL + (pw * NOW_X * i) / (fan.hist.length - 1);
  if (reveal > 0) {
    const last = reveal * (fan.hist.length - 1);
    const n = Math.floor(last);
    ctx.strokeStyle = "rgba(236,235,230,0.82)";
    ctx.lineWidth = 1.25;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(hx(0), Y(fan.hist[0]));
    for (let i = 1; i <= n; i++) ctx.lineTo(hx(i), Y(fan.hist[i]));
    if (n < fan.hist.length - 1) {
      const fr = last - n;
      const v = fan.hist[n] + (fan.hist[n + 1] - fan.hist[n]) * fr;
      ctx.lineTo(hx(n + fr), Y(v));
    }
    ctx.stroke();
  }

  // simulated futures
  const steps = fan.paths[0].length;
  const fx = (j: number) => xNow + ((w - padR - xNow) * j) / (steps - 1);
  const M = fan.paths.length;
  const k = reveal >= 1 ? sim * M : 0;
  const whole = Math.floor(k);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(236,235,230,0.11)";
  ctx.beginPath();
  for (let p = 0; p < Math.min(whole, M); p++) {
    const arr = fan.paths[p];
    ctx.moveTo(fx(0), Y(arr[0]));
    for (let j = 1; j < steps; j++) ctx.lineTo(fx(j), Y(arr[j]));
  }
  ctx.stroke();

  // the path being simulated right now (violet), drawn partially
  if (whole < M && k > 0) {
    const arr = fan.paths[whole];
    const upto = Math.max(1, Math.floor((k - whole) * (steps - 1)));
    ctx.strokeStyle = "rgba(139,123,255,0.85)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(fx(0), Y(arr[0]));
    for (let j = 1; j <= upto; j++) ctx.lineTo(fx(j), Y(arr[j]));
    ctx.stroke();
  }

  if (k >= M) {
    // 5th / 95th percentile edges + mean
    ctx.strokeStyle = "rgba(139,123,255,0.9)";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (const band of [fan.p5, fan.p95]) {
      ctx.moveTo(fx(0), Y(band[0]));
      for (let j = 1; j < steps; j++) ctx.lineTo(fx(j), Y(band[j]));
    }
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "rgba(236,235,230,0.55)";
    ctx.beginPath();
    ctx.moveTo(fx(0), Y(fan.mean[0]));
    for (let j = 1; j < steps; j++) ctx.lineTo(fx(j), Y(fan.mean[j]));
    ctx.stroke();
    ctx.restore();

    // live: one sampled future at a time lights up, then hands over
    if (!reduced) {
      const period = 1.7;
      const idx = Math.floor(t / period) % M;
      const fr = (t % period) / period;
      const a = Math.sin(Math.PI * fr) * 0.6;
      const arr = fan.paths[(idx * 17) % M];
      ctx.strokeStyle = `rgba(182,171,255,${a.toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(fx(0), Y(arr[0]));
      for (let j = 1; j < steps; j++) ctx.lineTo(fx(j), Y(arr[j]));
      ctx.stroke();
    }
  }

  // the present: a dot where history ends
  if (reveal >= 1) {
    const y = Y(fan.hist[fan.hist.length - 1]);
    if (!reduced) {
      const fr = (t % 2.2) / 2.2;
      ctx.strokeStyle = `rgba(139,123,255,${(0.55 * (1 - fr)).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(xNow, y, 3 + fr * 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "#ecebe6";
    ctx.beginPath();
    ctx.arc(xNow, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

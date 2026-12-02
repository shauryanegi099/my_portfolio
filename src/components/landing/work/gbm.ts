/**
 * Geometric Brownian motion, simulated for FIG. 3 (no market data anywhere).
 *
 *   S(t+Δt) = S(t) · exp((μ − σ²/2)·Δt + σ·√Δt · Z),   Z ~ N(0, 1)
 *
 * Z comes from a seeded mulberry32 stream through Box–Muller, so the first
 * ensemble is identical on every visit. 512 paths are simulated; the figure
 * draws a subset and computes every statistic (mean, 5th / 95th percentile,
 * cross-section histograms) from the whole ensemble.
 *
 * Pure data: no React, no canvas.
 */

export const GBM = {
  /** initial price (dimensionless, synthetic) */
  S0: 100,
  /** drift per unit time */
  mu: 0.05,
  /** volatility per √time */
  sigma: 0.25,
  /** horizon (time units) */
  T: 1,
  steps: 160,
  paths: 512,
  /** how many of the paths the figure draws */
  shown: 56,
  seed: 0x2f1a6b3d,
} as const;

export type GbmParams = { readonly [K in keyof typeof GBM]: number };

/** Small, fast, seedable PRNG → [0, 1). */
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

/** Standard normal samples via Box–Muller (both values of each pair are used). */
export function gaussian(rng: () => number) {
  let spare = 0;
  let hasSpare = false;
  return () => {
    if (hasSpare) {
      hasSpare = false;
      return spare;
    }
    let u = rng();
    while (u <= 1e-12) u = rng();
    const v = rng();
    const r = Math.sqrt(-2 * Math.log(u));
    const th = 2 * Math.PI * v;
    spare = r * Math.sin(th);
    hasSpare = true;
    return r * Math.cos(th);
  };
}

/** Linear-interpolated quantile of an ascending-sorted array. */
function quantile(sorted: Float32Array, q: number) {
  const pos = q * (sorted.length - 1);
  const i = Math.floor(pos);
  const f = pos - i;
  return i + 1 < sorted.length ? sorted[i] * (1 - f) + sorted[i + 1] * f : sorted[i];
}

/**
 * The plotted S range, from the analytic law of S(T) (log-normal): ±2.6σ√T
 * around the log-mean, rounded out to tens. Re-simulating never rescales the
 * axes, and the figure can draw its axes before anything is simulated.
 */
export function gbmDomain(p: GbmParams = GBM) {
  const m = Math.log(p.S0) + (p.mu - 0.5 * p.sigma * p.sigma) * p.T;
  const sd = p.sigma * Math.sqrt(p.T);
  return {
    lo: Math.floor(Math.exp(m - 2.6 * sd) / 10) * 10,
    hi: Math.ceil(Math.exp(m + 2.6 * sd) / 10) * 10,
  };
}

export type Ensemble = ReturnType<typeof createEnsemble>;

export function createEnsemble(p: GbmParams = GBM) {
  const stride = p.steps + 1;
  const n = p.paths;
  const data = new Float32Array(n * stride);
  const rng = mulberry32(p.seed);
  const gauss = gaussian(rng);
  const dt = p.T / p.steps;
  const drift = (p.mu - 0.5 * p.sigma * p.sigma) * dt;
  const vol = p.sigma * Math.sqrt(dt);

  const simulate = (i: number) => {
    const o = i * stride;
    let s = p.S0;
    data[o] = s;
    for (let k = 1; k < stride; k++) {
      s *= Math.exp(drift + vol * gauss());
      data[o + k] = s;
    }
  };
  for (let i = 0; i < n; i++) simulate(i);

  const mean = new Float32Array(stride);
  const p5 = new Float32Array(stride);
  const p95 = new Float32Array(stride);
  const col = new Float32Array(n);

  const computeStats = () => {
    for (let k = 0; k < stride; k++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const v = data[i * stride + k];
        col[i] = v;
        sum += v;
      }
      mean[k] = sum / n;
      col.sort();
      p5[k] = quantile(col, 0.05);
      p95[k] = quantile(col, 0.95);
    }
  };
  computeStats();

  const { lo, hi } = gbmDomain(p);

  return {
    params: p,
    stride,
    data,
    mean,
    p5,
    p95,
    lo,
    hi,
    /** value of path i at step k */
    at: (i: number, k: number) => data[i * stride + k],
    /**
     * Re-simulate paths `ids` with fresh draws from the same stream. Their old
     * values are copied into `backup` (ids.length × stride) first, so a figure
     * can crossfade from the old paths to the new ones. Stats are recomputed.
     */
    resample(ids: number[], backup: Float32Array) {
      ids.forEach((id, j) => {
        backup.set(data.subarray(id * stride, (id + 1) * stride), j * stride);
        simulate(id);
      });
      computeStats();
    },
    /** Counts of the cross-section at step k in `bins` equal bins over [lo, hi). */
    histogram(k: number, out: Float32Array) {
      const bins = out.length;
      out.fill(0);
      const scale = bins / (hi - lo);
      for (let i = 0; i < n; i++) {
        const b = Math.floor((data[i * stride + k] - lo) * scale);
        if (b >= 0 && b < bins) out[b]++;
      }
      return out;
    },
    /** Uniform integer in [0, max) from the simulation's own stream. */
    pick: (max: number) => Math.floor(rng() * max),
  };
}

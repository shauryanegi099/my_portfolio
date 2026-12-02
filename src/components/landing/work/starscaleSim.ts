/**
 * FIG. 4 engine: a landing-page wireframe (./wireframe) on a <Canvas2D>.
 *
 * Phases
 *   stars  a loose field of points, twinkling (the figure is near the screen)
 *   snap   scrolled to: every point flies to its place on an outline, the
 *          outlines solidify, the points dissolve, details + grid + labels
 *          arrive (≈2.6s). Stars → scale.
 *   live   the page reflows 1440 → 768 → 390 → 768 → … every ~3s: each
 *          element interpolates (staggered by block, glide ease) while the
 *          viewport frame narrows along a px ruler and every dimension label
 *          counts with it. Hovering (tapping) a block holds the loop and shows
 *          its grid spec; the breakpoint buttons jump and stop the loop.
 *
 * Two drawing modes: "ruler" (wide figures: one constant scale, the frame is
 * left-anchored under a 0–1440 px ruler, so the right edge literally reads
 * the width) and "fit" (phones: each layout scaled to fit, centred).
 *
 * No React state: DOM chrome (buttons, progress, readout) is written directly
 * and only when it changes. The canvas is not repainted while nothing moves.
 */
import type { CanvasSize, Frame } from "@/components/ui/Canvas2D";
import { mulberry32 } from "./gbm";
import { clamp01, glide, monoFont, PANEL, PAPER, rgba, swift, VIOLET, VIOLET_HI } from "./canvas";
import { BLOCKS, BPS, columns, CYCLE, ELS } from "./wireframe";

export type StarscaleDom = {
  readout: HTMLElement | null;
  buttons: (HTMLElement | null)[];
  bars: (HTMLElement | null)[];
  auto: HTMLElement | null;
};

export type StarscaleLayout = {
  mode: "ruler" | "fit";
  /** ruler mode: x (CSS px) of each breakpoint tick, and the ruler's y */
  ticks: number[];
  rulerY: number;
};

const NE = ELS.length;
const INK = "#0a0a0c";

const DWELL = 3.0; // s a layout holds before the next reflow
const DUR = 1.1; // s per element
const STAGGER = 0.055; // s between blocks (details follow their block)

// snap choreography (s after the trigger)
const FLY = 1.15;
const FLY_SPREAD = 0.5;
const OUTLINE = [1.0, 1.75] as const;
const STARS_OUT = [1.4, 2.3] as const;
const DETAILS = [1.5, 2.25] as const;
const GRID = [1.7, 2.4] as const;
const LABELS = [1.8, 2.55] as const;
const RULER = [0.8, 1.9] as const;
const SNAP_END = 2.6;

const win = (age: number, w: readonly [number, number]) => clamp01((age - w[0]) / (w[1] - w[0]));

const delayOf = (i: number) => {
  const e = ELS[i];
  if (e.block < 0) return 0;
  return e.block * STAGGER + (e.kind === "block" ? 0 : 0.035);
};

export type StarscaleSim = ReturnType<typeof createStarscaleSim>;

export function createStarscaleSim() {
  /* ---- geometry ---- */
  let W = 1;
  let H = 1;
  let phone = false;
  let mode: "ruler" | "fit" = "ruler";
  let padX = 24;
  let frameTop = 72;
  let rulerY = 52;
  let availW = 1;
  let availH = 1;
  let sRuler = 0.4;
  let fs = 10;

  /* last frame's transform (for taps between frames) */
  let ox = 0;
  let oy = 0;
  let sc = 1;

  /* ---- layout state ---- */
  const cur = new Float32Array(NE * 4);
  const curA = new Float32Array(NE);
  const from = new Float32Array(NE * 4);
  const fromA = new Float32Array(NE);
  const setLayout = (dst: Float32Array, dstA: Float32Array, bp: number) => {
    for (let i = 0; i < NE; i++) {
      const r = ELS[i].r[bp];
      dst[i * 4] = r[0];
      dst[i * 4 + 1] = r[1];
      dst[i * 4 + 2] = r[2];
      dst[i * 4 + 3] = r[3];
      dstA[i] = ELS[i].a[bp];
    }
  };
  setLayout(cur, curA, 0);
  setLayout(from, fromA, 0);

  let toBp = 0;
  let prevBp = 0;
  let inTrans = false;
  let transT0 = 0;
  let pendingGo = -1;
  let cycleI = 0;
  let dwell = 0;
  let auto = true;
  let focusHold = false;
  let tapBlock = -1;
  let gridMix = 1;

  let phase: "stars" | "snap" | "live" = "stars";
  let startReq = false;
  let snapT0 = 0;

  /* ---- stars ---- */
  const N_MAX = 360;
  let N = N_MAX;
  const rng = mulberry32(0x5ca1ab1e);
  const s0x = new Float32Array(N_MAX);
  const s0y = new Float32Array(N_MAX);
  const stx = new Float32Array(N_MAX);
  const sty = new Float32Array(N_MAX);
  const sDelay = new Float32Array(N_MAX);
  const sArc = new Float32Array(N_MAX);
  const sFreq = new Float32Array(N_MAX);
  const sPhase = new Float32Array(N_MAX);
  const sBase = new Float32Array(N_MAX);
  const sSize = new Float32Array(N_MAX);
  /** gaussian offsets in units of the figure size (fixed per star) */
  const gOffX = new Float32Array(N_MAX);
  const gOffY = new Float32Array(N_MAX);
  for (let i = 0; i < N_MAX; i++) {
    const u = Math.max(1e-9, rng());
    const v = rng();
    const r = Math.sqrt(-2 * Math.log(u));
    gOffX[i] = r * Math.cos(2 * Math.PI * v);
    gOffY[i] = r * Math.sin(2 * Math.PI * v);
    sDelay[i] = rng() * FLY_SPREAD;
    sArc[i] = (rng() - 0.5) * 0.22;
    sFreq[i] = 0.6 + rng() * 1.6;
    sPhase[i] = rng() * Math.PI * 2;
    sBase[i] = 0.16 + Math.pow(rng(), 2.2) * 0.62;
    sSize[i] = 1 + rng() * 0.9;
  }

  /* ---- change detection / DOM ---- */
  let dirty = true;
  let lastSig = "";
  let lastReadout = "";
  let lastBtn = -1;
  let lastAuto: boolean | null = null;
  const lastBar = [-1, -1, -1];

  /** current screen transform from the frame element (index 0) */
  const transform = (fw: number, fh: number) => {
    if (mode === "ruler") {
      sc = sRuler;
      ox = padX;
    } else {
      sc = Math.min(availW / fw, availH / fh);
      ox = (W - fw * sc) / 2;
    }
    oy = frameTop;
  };

  /** star targets: points spread along the outlines of the desktop layout */
  const placeStars = () => {
    N = phone ? 200 : N_MAX;
    const fw = BPS[0].vw;
    const fh = BPS[0].vh;
    const s = mode === "ruler" ? sRuler : Math.min(availW / fw, availH / fh);
    const x0 = mode === "ruler" ? padX : (W - fw * s) / 2;
    const rects: [number, number, number, number][] = [];
    for (let i = 0; i < NE; i++) {
      const e = ELS[i];
      if (e.kind !== "frame" && e.kind !== "block") continue;
      const r = e.r[0];
      rects.push([x0 + r[0] * s, frameTop + r[1] * s, r[2] * s, r[3] * s]);
    }
    let total = 0;
    for (const r of rects) total += 2 * (r[2] + r[3]);
    for (let j = 0; j < N; j++) {
      let u = ((j + 0.5) / N) * total;
      let k = 0;
      while (k < rects.length - 1 && u > 2 * (rects[k][2] + rects[k][3])) {
        u -= 2 * (rects[k][2] + rects[k][3]);
        k++;
      }
      const [x, y, w, h] = rects[k];
      let px: number;
      let py: number;
      if (u < w) {
        px = x + u;
        py = y;
      } else if (u < w + h) {
        px = x + w;
        py = y + (u - w);
      } else if (u < 2 * w + h) {
        px = x + w - (u - w - h);
        py = y + h;
      } else {
        px = x;
        py = y + h - (u - 2 * w - h);
      }
      stx[j] = px;
      sty[j] = py;
      // the loose field: each star starts near-ish its place, so the cloud
      // already hints at the structure it will become
      s0x[j] = Math.min(W - 6, Math.max(6, px + gOffX[j] * W * 0.24));
      s0y[j] = Math.min(H - 6, Math.max(6, py + gOffY[j] * H * 0.26));
    }
  };

  const startTrans = (bp: number, t: number) => {
    from.set(cur);
    fromA.set(curA);
    prevBp = toBp;
    toBp = bp;
    transT0 = t;
    inTrans = true;
    gridMix = 0;
    dwell = 0;
    dirty = true;
  };

  const hitBlock = (x: number, y: number) => {
    const fx = ox + cur[2] * sc;
    const fy = oy + cur[3] * sc;
    if (x < ox || x > fx || y < oy || y > fy) return -1;
    for (let i = NE - 1; i >= 0; i--) {
      const e = ELS[i];
      if (e.kind !== "block" || curA[i] < 0.5) continue;
      const X = ox + cur[i * 4] * sc;
      const Y = oy + cur[i * 4 + 1] * sc;
      if (x >= X && x <= X + cur[i * 4 + 2] * sc && y >= Y && y <= Y + cur[i * 4 + 3] * sc) return e.block;
    }
    return -1;
  };

  const blockEl = (b: number) => ELS.findIndex((e) => e.kind === "block" && e.block === b);
  const BLOCK_EL = BLOCKS.map((_, b) => blockEl(b));

  /** text fitted to a width: full, else the fallback, else nothing */
  const fit = (ctx: CanvasRenderingContext2D, full: string, short: string, max: number) => {
    if (ctx.measureText(full).width <= max) return full;
    if (ctx.measureText(short).width <= max) return short;
    return "";
  };

  return {
    start() {
      if (phase === "stars") startReq = true;
    },

    /**
     * Straight to the live wireframe, wherever the intro is (a control took
     * focus: it must never sit over a half-drawn figure). True if it changed
     * anything.
     */
    skipIntro() {
      startReq = false;
      if (phase === "live") return false;
      phase = "live";
      prevBp = toBp;
      setLayout(cur, curA, toBp);
      inTrans = false;
      gridMix = 1;
      dwell = 0;
      dirty = true;
      return true;
    },

    /** jump to a breakpoint (buttons); stops the loop */
    goTo(bp: number) {
      auto = false;
      pendingGo = bp;
      const ci = CYCLE.indexOf(bp as (typeof CYCLE)[number]);
      if (ci >= 0) cycleI = ci;
      dirty = true;
    },

    toggleAuto() {
      auto = !auto;
      dwell = 0;
      dirty = true;
      return auto;
    },

    setFocusHold(on: boolean) {
      focusHold = on;
    },

    /** force the next frame to paint (e.g. once Geist Mono has loaded) */
    invalidate() {
      dirty = true;
    },

    /** touch: select / deselect the block under a tap */
    tap(x: number, y: number) {
      if (phase !== "live") return;
      const b = hitBlock(x, y);
      tapBlock = b === tapBlock ? -1 : b;
      dirty = true;
    },

    layout(): StarscaleLayout {
      return {
        mode,
        ticks: BPS.map((bp) => padX + bp.vw * sRuler),
        rulerY,
      };
    },

    setup(s: CanvasSize) {
      W = s.w;
      H = s.h;
      phone = W < 560;
      mode = phone ? "fit" : "ruler";
      fs = phone ? 9 : 9.5;
      padX = phone ? 16 : 24;
      // chrome: ruler band on top (ruler mode) or a button row (fit), and
      // room under the frame for its size label + the readout row
      frameTop = mode === "ruler" ? 78 : 64;
      rulerY = frameTop - 22;
      const bottom = phone ? 78 : 70;
      availW = W - 2 * padX;
      availH = H - frameTop - bottom;
      sRuler = Math.min(availW / 1440, availH / 1024);
      placeStars();
      transform(cur[2], cur[3]);
      dirty = true;
      lastReadout = "";
      lastBtn = -1;
      lastAuto = null;
      lastBar.fill(-1);
    },

    draw(f: Frame, dom: StarscaleDom) {
      const { ctx, t, dt, pointer, reduced } = f;

      /* ---- phase clock ---- */
      if (reduced) {
        if (phase !== "live") {
          phase = "live";
          auto = false;
          dirty = true;
        }
      } else if (startReq && phase === "stars") {
        startReq = false;
        phase = "snap";
        snapT0 = t;
      }

      /* ---- requests from the DOM ---- */
      if (pendingGo >= 0) {
        const bp = pendingGo;
        pendingGo = -1;
        if (reduced || phase !== "live") {
          // instant: reduced motion, or a jump before the intro has finished
          // (the intro is skipped rather than left half-played)
          phase = "live";
          toBp = bp;
          prevBp = bp;
          setLayout(cur, curA, bp);
          inTrans = false;
          gridMix = 1;
          dirty = true;
        } else if (bp !== toBp || inTrans) startTrans(bp, t);
      }

      const age = phase === "snap" ? t - snapT0 : phase === "live" ? 1e9 : -1;
      if (phase === "snap" && age >= SNAP_END) {
        phase = "live";
        dwell = 0;
        dirty = true;
      }

      /* ---- hover / hold ---- */
      const hover = phase === "live" && pointer.inside && pointer.type !== "touch" ? hitBlock(pointer.x, pointer.y) : -1;
      const active = hover >= 0 ? hover : phase === "live" ? tapBlock : -1;
      const held = active >= 0 || focusHold || !auto || reduced;

      /* ---- the loop ---- */
      if (phase === "live" && !inTrans && !held) {
        dwell += dt;
        if (dwell >= DWELL) {
          cycleI = (cycleI + 1) % CYCLE.length;
          startTrans(CYCLE[cycleI], t);
        }
      }

      /* ---- interpolate ---- */
      if (inTrans) {
        const a = t - transT0;
        let done = true;
        for (let i = 0; i < NE; i++) {
          const p = clamp01((a - delayOf(i)) / DUR);
          if (p < 1) done = false;
          const k = glide(p);
          const r = ELS[i].r[toBp];
          const o = i * 4;
          cur[o] = from[o] + (r[0] - from[o]) * k;
          cur[o + 1] = from[o + 1] + (r[1] - from[o + 1]) * k;
          cur[o + 2] = from[o + 2] + (r[2] - from[o + 2]) * k;
          cur[o + 3] = from[o + 3] + (r[3] - from[o + 3]) * k;
          curA[i] = fromA[i] + (ELS[i].a[toBp] - fromA[i]) * k;
        }
        gridMix = swift(clamp01(a / (DUR * 0.9)));
        if (done) {
          inTrans = false;
          gridMix = 1;
        }
      }

      /* ---- DOM chrome ---- */
      const bp = BPS[toBp];
      if (lastBtn !== toBp) {
        lastBtn = toBp;
        dom.buttons.forEach((b, i) => {
          if (!b) return;
          b.toggleAttribute("data-active", i === toBp);
          b.setAttribute("aria-pressed", String(i === toBp));
        });
      }
      if (lastAuto !== auto && dom.auto) {
        lastAuto = auto;
        dom.auto.setAttribute("aria-pressed", String(auto));
        dom.auto.toggleAttribute("data-on", auto);
      }
      for (let i = 0; i < 3; i++) {
        const el = dom.bars[i];
        if (!el) continue;
        const v = i === toBp && auto && phase === "live" && !inTrans ? Math.round(clamp01(dwell / DWELL) * 200) / 200 : 0;
        if (v !== lastBar[i]) {
          lastBar[i] = v;
          el.style.transform = `scaleX(${v})`;
        }
      }
      let readout: string;
      if (active >= 0) {
        const o = BLOCK_EL[active] * 4;
        readout = `${BLOCKS[active].name} · ${Math.round(cur[o + 2])}×${Math.round(cur[o + 3])} · ${BLOCKS[active].spec[toBp]} · x ${Math.round(cur[o])}, y ${Math.round(cur[o + 1])}`;
      } else {
        readout = `${bp.cols} cols · gutter ${bp.gutter} · margin ${bp.margin}${inTrans ? " · reflowing" : ""}`;
      }
      if (readout !== lastReadout && dom.readout) {
        lastReadout = readout;
        dom.readout.textContent = readout;
      }

      /* ---- skip the paint when nothing visible changed ---- */
      const sig = `${phase}|${active}|${toBp}`;
      if (phase === "live" && !inTrans && !dirty && sig === lastSig) return;
      dirty = false;
      lastSig = sig;

      /* ============================ paint ============================ */
      ctx.clearRect(0, 0, W, H);
      const fw = cur[2];
      const fh = cur[3];
      transform(fw, fh);
      const X = (x: number) => ox + x * sc;
      const Y = (y: number) => oy + y * sc;
      const FW = fw * sc;
      const FH = fh * sc;

      const aOutline = phase === "stars" ? 0 : win(age, OUTLINE);
      const aDetails = phase === "stars" ? 0 : win(age, DETAILS);
      const aGrid = phase === "stars" ? 0 : win(age, GRID);
      const aLabels = phase === "stars" ? 0 : win(age, LABELS);
      const aRuler = phase === "stars" ? 0 : glide(win(age, RULER));
      ctx.font = monoFont(fs);
      ctx.textBaseline = "middle";

      /* ruler (wide figures): 0–1440 px; the frame's right edge reads the width */
      if (mode === "ruler" && aRuler > 0) {
        const len = 1440 * sc * aRuler;
        const ry = Math.round(rulerY) + 0.5;
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(PAPER, 0.2);
        ctx.beginPath();
        ctx.moveTo(padX, ry);
        ctx.lineTo(padX + len, ry);
        for (let px = 0; px <= 1440; px += 80) {
          const x = Math.round(padX + px * sc) + 0.5;
          if (x > padX + len + 0.5) break;
          ctx.moveTo(x, ry);
          ctx.lineTo(x, ry + 3);
        }
        ctx.stroke();
        ctx.strokeStyle = rgba(PAPER, 0.42);
        ctx.beginPath();
        for (const v of [0, ...BPS.map((b) => b.vw)]) {
          const x = Math.round(padX + v * sc) + 0.5;
          if (x > padX + len + 0.5) continue;
          ctx.moveTo(x, ry - 4);
          ctx.lineTo(x, ry + 6);
        }
        ctx.stroke();
        if (aOutline > 0) {
          // the current width: a violet run along the ruler + a lead to the frame
          const xw = Math.round(padX + FW) + 0.5;
          ctx.strokeStyle = rgba(VIOLET, 0.85 * aOutline);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(padX, ry);
          ctx.lineTo(xw, ry);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(xw, ry - 6);
          ctx.lineTo(xw, oy);
          ctx.stroke();
        }
      }

      if (aOutline > 0) {
        /* the viewport: a tone step down, clipped content */
        ctx.globalAlpha = aOutline;
        ctx.fillStyle = INK;
        ctx.fillRect(ox, oy, FW, FH);
        ctx.globalAlpha = 1;

        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, FW, FH);
        ctx.clip();

        // layout grid (crossfades between breakpoints)
        if (aGrid > 0) {
          const drawCols = (b: number, a: number) => {
            if (a <= 0.01) return;
            ctx.fillStyle = rgba(VIOLET, 0.042 * a * aGrid);
            ctx.beginPath();
            for (const [cx, cw] of columns(BPS[b])) ctx.rect(X(cx), oy, cw * sc, FH);
            ctx.fill();
          };
          drawCols(toBp, gridMix);
          if (prevBp !== toBp) drawCols(prevBp, 1 - gridMix);
        }

        // the inspected block's columns
        if (active >= 0) {
          const o = BLOCK_EL[active] * 4;
          const bx0 = cur[o];
          const bx1 = cur[o] + cur[o + 2];
          ctx.fillStyle = rgba(VIOLET, 0.13);
          ctx.beginPath();
          for (const [cx, cw] of columns(bp)) {
            if (cx + cw <= bx0 || cx >= bx1) continue;
            ctx.rect(X(cx), Y(cur[o + 1]), cw * sc, cur[o + 3] * sc);
          }
          ctx.fill();
        }

        // details: one batched fill/stroke per kind
        if (aDetails > 0) {
          const passes: [kind: string, style: string][] = [
            ["line", rgba(PAPER, 0.11 * aDetails)],
            ["bar", rgba(PAPER, 0.17 * aDetails)],
            ["cta", rgba(PAPER, 0.32 * aDetails)],
          ];
          for (const [kind, style] of passes) {
            ctx.fillStyle = style;
            for (let i = 0; i < NE; i++) {
              const e = ELS[i];
              if (e.kind !== kind || curA[i] < 0.01) continue;
              const o = i * 4;
              ctx.globalAlpha = curA[i];
              ctx.fillRect(X(cur[o]), Y(cur[o + 1]), Math.max(0.75, cur[o + 2] * sc), Math.max(0.75, cur[o + 3] * sc));
            }
          }
          ctx.globalAlpha = 1;
          ctx.lineWidth = 1;
          ctx.strokeStyle = rgba(PAPER, 0.16 * aDetails);
          ctx.beginPath();
          const cross = new Path2D();
          for (let i = 0; i < NE; i++) {
            if (ELS[i].kind !== "image") continue;
            const o = i * 4;
            const x = Math.round(X(cur[o])) + 0.5;
            const y = Math.round(Y(cur[o + 1])) + 0.5;
            const w = Math.round(cur[o + 2] * sc);
            const h = Math.round(cur[o + 3] * sc);
            ctx.rect(x, y, w, h);
            cross.moveTo(x, y);
            cross.lineTo(x + w, y + h);
            cross.moveTo(x + w, y);
            cross.lineTo(x, y + h);
          }
          ctx.stroke();
          ctx.strokeStyle = rgba(PAPER, 0.07 * aDetails);
          ctx.stroke(cross);
        }

        // blocks
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(PAPER, 0.24 * aOutline);
        ctx.beginPath();
        for (let b = 0; b < BLOCKS.length; b++) {
          if (b === active) continue;
          const o = BLOCK_EL[b] * 4;
          ctx.rect(Math.round(X(cur[o])) + 0.5, Math.round(Y(cur[o + 1])) + 0.5, Math.round(cur[o + 2] * sc), Math.round(cur[o + 3] * sc));
        }
        ctx.stroke();
        if (active >= 0) {
          const o = BLOCK_EL[active] * 4;
          const x = Math.round(X(cur[o])) + 0.5;
          const y = Math.round(Y(cur[o + 1])) + 0.5;
          const w = Math.round(cur[o + 2] * sc);
          const h = Math.round(cur[o + 3] * sc);
          ctx.fillStyle = rgba(VIOLET, 0.07);
          ctx.fillRect(x, y, w, h);
          ctx.strokeStyle = rgba(VIOLET, 0.95);
          ctx.lineWidth = 1.25;
          ctx.strokeRect(x, y, w, h);
          ctx.lineWidth = 1;
        }
        ctx.restore();

        // the frame itself
        ctx.strokeStyle = rgba(PAPER, 0.36 * aOutline);
        ctx.strokeRect(Math.round(ox) + 0.5, Math.round(oy) + 0.5, Math.round(FW), Math.round(FH));

        // content continuing below the fold: block edges run on, fading out
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox - 1, oy + FH + 1, FW + 2, 26);
        ctx.clip();
        const fade = ctx.createLinearGradient(0, oy + FH, 0, oy + FH + 26);
        fade.addColorStop(0, rgba(PAPER, 0.4 * aOutline));
        fade.addColorStop(1, rgba(PAPER, 0));
        ctx.strokeStyle = fade;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        for (let b = 0; b < BLOCKS.length; b++) {
          const o = BLOCK_EL[b] * 4;
          if (cur[o + 1] + cur[o + 3] <= fh + 0.5) continue;
          const x0 = Math.round(X(cur[o])) + 0.5;
          const x1 = Math.round(X(cur[o] + cur[o + 2])) + 0.5;
          const yTop = Math.max(oy + FH, Y(cur[o + 1]));
          ctx.moveTo(x0, yTop);
          ctx.lineTo(x0, oy + FH + 26);
          ctx.moveTo(x1, yTop);
          ctx.lineTo(x1, oy + FH + 26);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        /* labels: block legends on their top edges, counting through reflows */
        if (aLabels > 0) {
          ctx.textAlign = "left";
          for (let b = 0; b < BLOCKS.length; b++) {
            const o = BLOCK_EL[b] * 4;
            const by = cur[o + 1];
            if (by > fh - 12) continue; // below the fold
            const w = Math.round(cur[o + 2]);
            const h = Math.round(cur[o + 3]);
            const isActive = b === active;
            const full = isActive ? `${BLOCKS[b].name} · ${BLOCKS[b].spec[toBp]}` : `${BLOCKS[b].name} · ${w}×${h}`;
            const short = isActive ? BLOCKS[b].name : `${w}×${h}`;
            const x = Math.max(ox + 4, X(cur[o]) + 6);
            const maxW = Math.min(X(cur[o] + cur[o + 2]), ox + FW) - x - 6;
            const text = fit(ctx, full, short, maxW);
            if (!text) continue;
            const ly = by <= 1 ? Y(by) + 9 : Y(by);
            const tw = ctx.measureText(text).width;
            ctx.globalAlpha = aLabels;
            ctx.fillStyle = INK;
            ctx.fillRect(x - 3, ly - 6, tw + 6, 12);
            ctx.fillStyle = isActive ? rgba(VIOLET_HI, 1) : rgba(PAPER, 0.5);
            ctx.fillText(text, x, ly + 0.5);
          }
          ctx.globalAlpha = 1;

          // the inspected block's size tag, in its bottom-right corner
          if (active >= 0) {
            const o = BLOCK_EL[active] * 4;
            const text = `${Math.round(cur[o + 2])} × ${Math.round(cur[o + 3])}`;
            const tw = ctx.measureText(text).width + 10;
            const right = Math.min(X(cur[o] + cur[o + 2]), ox + FW);
            const bottom = Math.min(Y(cur[o + 1] + cur[o + 3]), oy + FH);
            const tx = Math.max(ox + 1, right - tw - 1);
            const ty = Math.max(oy + 1, bottom - 16);
            ctx.fillStyle = rgba(VIOLET, 1);
            ctx.fillRect(tx, ty, tw, 15);
            ctx.fillStyle = INK;
            ctx.fillText(text, tx + 5, ty + 8);
          }

          // the viewport's size, under its bottom-right corner
          const vt = `${Math.round(fw)} × ${Math.round(fh)}`;
          const vtw = ctx.measureText(vt).width;
          const vx = Math.max(ox + FW, padX + vtw);
          ctx.globalAlpha = aLabels;
          ctx.fillStyle = PANEL;
          ctx.fillRect(vx - vtw - 4, oy + FH + 7, vtw + 4, 14);
          ctx.globalAlpha = 1;
          ctx.fillStyle = rgba(PAPER, 0.62 * aLabels);
          ctx.textAlign = "right";
          ctx.fillText(vt, vx, oy + FH + 14);
          ctx.textAlign = "left";
        }
      }

      /* stars: the loose field, the flight, the dissolve */
      if (phase !== "live") {
        const fade = phase === "snap" ? 1 - win(age, STARS_OUT) : 1;
        if (fade > 0) {
          const buckets: Path2D[] = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
          for (let j = 0; j < N; j++) {
            let x = s0x[j];
            let y = s0y[j];
            let a = sBase[j] * (0.62 + 0.38 * Math.sin(sFreq[j] * t + sPhase[j]));
            if (phase === "snap") {
              const p = clamp01((age - sDelay[j]) / FLY);
              const k = swift(p);
              const dx = stx[j] - x;
              const dy = sty[j] - y;
              const bow = Math.sin(Math.PI * k) * sArc[j];
              x += dx * k - dy * bow;
              y += dy * k + dx * bow;
              a = a + (0.9 - a) * k;
            }
            a *= fade;
            if (a < 0.03) continue;
            const bi = Math.min(3, Math.floor(a * 4));
            const sz = sSize[j];
            buckets[bi].rect(x - sz / 2, y - sz / 2, sz, sz);
          }
          for (let bi = 0; bi < 4; bi++) {
            ctx.fillStyle = rgba(PAPER, (bi + 0.6) / 4);
            ctx.fill(buckets[bi]);
          }
        }
      }
    },
  };
}

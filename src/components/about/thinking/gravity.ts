/**
 * Plate 02.3 — N-body gravity.
 *
 * A heavy central mass M (anchored: M ≫ everything else), four planets that
 * feel M, each other and the cursor (true N-body among the planets), and a
 * disc of massless test particles that feel all of them. Newton's law with
 * Plummer softening, a = G m r / (|r|² + ε²)^{3/2}, integrated with
 * semi-implicit (symplectic) Euler, two substeps per frame.
 *
 * The cursor is an extra attracting mass (0.14 M hovering, 0.55 M pressed).
 * Readout: total mechanical energy of the planets in units of G M² / R,
 * which stays put on its own and moves when the cursor does work on them.
 *
 * Reduced motion: a still long exposure of the same system; a click / tap
 * drops the 0.55 M mass at that point and re-exposes the plate with it.
 */
import type { CanvasSize, Frame, Pointer } from "@/components/ui/Canvas2D";
import { RGB, damp, monoFont, mulberry32, rgba, signed } from "./viz";

const PLANETS = [
  { r: 0.3, m: 0.003, size: 2.6 },
  { r: 0.47, m: 0.008, size: 3.2 },
  { r: 0.66, m: 0.024, size: 4.6 },
  { r: 0.88, m: 0.005, size: 3 },
] as const;
const NPL = PLANETS.length;
const K = 9; // particle trail samples (one per frame)
const KP = 120; // planet trail samples (every other frame)
const KL = 28; // reduced motion: long-exposure samples per particle
const SUB = 2; // integrator substeps per frame
const PERIOD_R = 17; // seconds per orbit at r = R
const M_HOVER = 0.14; // cursor mass, units of M
const M_PRESS = 0.55;
const SEED = 0x9e3779;

export function createGravityViz() {
  let N = 0;
  let W = 1;
  let H = 1;
  let cxS = 0;
  let cyS = 0;
  let R = 100;
  let GM = 1;
  let eS2 = 36;
  let eP2 = 16;
  let eC2 = 400;

  const gmP = new Float64Array(NPL);
  const plx = new Float64Array(NPL);
  const ply = new Float64Array(NPL);
  const plvx = new Float64Array(NPL);
  const plvy = new Float64Array(NPL);
  const plTrail = new Float32Array(NPL * KP * 2);
  const plLen = new Int32Array(NPL);
  let pti = 0;

  let x = new Float32Array(0);
  let y = new Float32Array(0);
  let vx = new Float32Array(0);
  let vy = new Float32Array(0);
  let life = new Float32Array(0);
  let infl = new Uint8Array(0);
  let trail = new Float32Array(0);
  let ti = 0;
  let longT: Float32Array | null = null;
  let lti = 0;

  let frame = 0;
  let cm = 0;
  let curX = -1e4;
  let curY = -1e4;
  let seenClicks = 0;
  let rng = mulberry32(SEED);
  let eClock = 0;
  let active = false;
  let reduced = false;
  let ready = false;
  let ctxRef: CanvasRenderingContext2D | null = null;

  let elE: HTMLElement | null = null;
  let elN: HTMLElement | null = null;
  let shownE = "";

  /** circular orbit speed at radius r under the softened central force */
  const vCirc = (r: number) => Math.sqrt((GM * r * r) / Math.pow(r * r + eS2, 1.5));

  function placePlanet(p: number, theta: number) {
    const r = PLANETS[p].r * R;
    plx[p] = cxS + r * Math.cos(theta);
    ply[p] = cyS + r * Math.sin(theta);
    const v = vCirc(r);
    plvx[p] = -v * Math.sin(theta);
    plvy[p] = v * Math.cos(theta);
    plLen[p] = 0;
  }

  function spawn(i: number, initial: boolean) {
    let px = 0;
    let py = 0;
    let r = 0;
    let th = 0;
    for (let tries = 0; tries < 4; tries++) {
      const u = rng();
      r = R * (initial ? 0.13 + 0.89 * Math.pow(u, 0.85) : 0.3 + 0.72 * u);
      th = rng() * Math.PI * 2;
      px = cxS + r * Math.cos(th);
      py = cyS + r * Math.sin(th);
      // never respawn right under the cursor's well
      if (cm < 0.01 || (px - curX) * (px - curX) + (py - curY) * (py - curY) > 8100) break;
    }
    const v = vCirc(r) * (1 + (rng() - 0.5) * 0.09);
    const tilt = (rng() - 0.5) * 0.08;
    x[i] = px;
    y[i] = py;
    vx[i] = -v * Math.sin(th + tilt);
    vy[i] = v * Math.cos(th + tilt);
    life[i] = initial ? 1 : 0;
    const o = i * K * 2;
    for (let k = 0; k < K; k++) {
      trail[o + k * 2] = px;
      trail[o + k * 2 + 1] = py;
    }
    if (longT) {
      const ol = i * KL * 2;
      for (let k = 0; k < KL; k++) {
        longT[ol + k * 2] = px;
        longT[ol + k * 2 + 1] = py;
      }
    }
  }

  function init() {
    rng = mulberry32(SEED);
    for (let p = 0; p < NPL; p++) placePlanet(p, rng() * Math.PI * 2);
    for (let i = 0; i < N; i++) spawn(i, true);
    infl.fill(0);
    ti = 0;
    pti = 0;
    frame = 0;
  }

  /** one semi-implicit Euler step: v += a(x)·h, then x += v·h */
  function step(h: number) {
    const cOn = cm > 0.002;
    const gmc = GM * cm;
    let dx = 0;
    let dy = 0;
    let r2 = 0;
    let inv = 0;

    for (let p = 0; p < NPL; p++) {
      dx = cxS - plx[p];
      dy = cyS - ply[p];
      r2 = dx * dx + dy * dy + eS2;
      inv = GM / (r2 * Math.sqrt(r2));
      let ax = dx * inv;
      let ay = dy * inv;
      for (let q = 0; q < NPL; q++) {
        if (q === p) continue;
        dx = plx[q] - plx[p];
        dy = ply[q] - ply[p];
        r2 = dx * dx + dy * dy + eP2;
        inv = gmP[q] / (r2 * Math.sqrt(r2));
        ax += dx * inv;
        ay += dy * inv;
      }
      if (cOn) {
        dx = curX - plx[p];
        dy = curY - ply[p];
        r2 = dx * dx + dy * dy + eC2;
        inv = gmc / (r2 * Math.sqrt(r2));
        ax += dx * inv;
        ay += dy * inv;
      }
      plvx[p] += ax * h;
      plvy[p] += ay * h;
    }
    for (let p = 0; p < NPL; p++) {
      plx[p] += plvx[p] * h;
      ply[p] += plvy[p] * h;
    }

    for (let i = 0; i < N; i++) {
      const xi = x[i];
      const yi = y[i];
      dx = cxS - xi;
      dy = cyS - yi;
      r2 = dx * dx + dy * dy + eS2;
      inv = GM / (r2 * Math.sqrt(r2));
      let ax = dx * inv;
      let ay = dy * inv;
      const aStar2 = ax * ax + ay * ay;
      for (let p = 0; p < NPL; p++) {
        dx = plx[p] - xi;
        dy = ply[p] - yi;
        r2 = dx * dx + dy * dy + eP2;
        inv = gmP[p] / (r2 * Math.sqrt(r2));
        ax += dx * inv;
        ay += dy * inv;
      }
      let flag = 0;
      if (cOn) {
        dx = curX - xi;
        dy = curY - yi;
        r2 = dx * dx + dy * dy + eC2;
        inv = gmc / (r2 * Math.sqrt(r2));
        const cax = dx * inv;
        const cay = dy * inv;
        ax += cax;
        ay += cay;
        if (cax * cax + cay * cay > aStar2 * 0.3) flag = 1;
      }
      infl[i] = flag;
      const nvx = vx[i] + ax * h;
      const nvy = vy[i] + ay * h;
      vx[i] = nvx;
      vy[i] = nvy;
      x[i] = xi + nvx * h;
      y[i] = yi + nvy * h;
    }
  }

  /** escapes and collisions with the star respawn; lost planets re-enter on their orbit */
  function bounds(dt: number) {
    const maxR2 = 2.3 * R * (2.3 * R);
    const minR2 = 0.035 * R * (0.035 * R) + 9;
    for (let i = 0; i < N; i++) {
      const dx = x[i] - cxS;
      const dy = y[i] - cyS;
      const r2 = dx * dx + dy * dy;
      if (!(r2 < maxR2) || r2 < minR2) spawn(i, false);
      else if (life[i] < 1) life[i] = Math.min(1, life[i] + dt * 2.2);
    }
    for (let p = 0; p < NPL; p++) {
      const dx = plx[p] - cxS;
      const dy = ply[p] - cyS;
      const r2 = dx * dx + dy * dy;
      if (!(r2 < 2.6 * R * (2.6 * R)) || r2 < 0.05 * R * (0.05 * R)) placePlanet(p, rng() * Math.PI * 2);
    }
  }

  function sample(planetsEvery: number) {
    ti = (ti + 1) % K;
    for (let i = 0; i < N; i++) {
      const o = (i * K + ti) * 2;
      trail[o] = x[i];
      trail[o + 1] = y[i];
    }
    if (frame % planetsEvery === 0) {
      pti = (pti + 1) % KP;
      for (let p = 0; p < NPL; p++) {
        const o = (p * KP + pti) * 2;
        plTrail[o] = plx[p];
        plTrail[o + 1] = ply[p];
        if (plLen[p] < KP) plLen[p]++;
      }
    }
    frame++;
  }

  /** total mechanical energy of the planets, in units of G M² / R */
  function energy(): number {
    let e = 0;
    for (let p = 0; p < NPL; p++) {
      const m = PLANETS[p].m;
      const dx = plx[p] - cxS;
      const dy = ply[p] - cyS;
      e += 0.5 * m * (plvx[p] * plvx[p] + plvy[p] * plvy[p]) - (GM * m) / Math.sqrt(dx * dx + dy * dy + eS2);
      for (let q = p + 1; q < NPL; q++) {
        const ex = plx[q] - plx[p];
        const ey = ply[q] - ply[p];
        e -= (GM * m * PLANETS[q].m) / Math.sqrt(ex * ex + ey * ey + eP2);
      }
    }
    return e / (GM / R);
  }

  function hud() {
    if (!elE) return;
    const s = `E = ${signed(energy(), 4)}`;
    if (s !== shownE) {
      elE.textContent = s;
      shownE = s;
    }
  }

  function drawPlanetTrails(ctx: CanvasRenderingContext2D, alpha: number) {
    const bands = 4;
    ctx.lineWidth = 1.25;
    for (let p = 0; p < NPL; p++) {
      const len = plLen[p];
      if (len < 3) continue;
      for (let b = 0; b < bands; b++) {
        const k0 = Math.floor((b * (len - 1)) / bands);
        const k1 = Math.floor(((b + 1) * (len - 1)) / bands);
        ctx.beginPath();
        for (let k = k0; k <= k1; k++) {
          const o = (p * KP + ((pti - k + KP) % KP)) * 2;
          if (k === k0) ctx.moveTo(plTrail[o], plTrail[o + 1]);
          else ctx.lineTo(plTrail[o], plTrail[o + 1]);
        }
        ctx.strokeStyle = rgba(RGB.paper, alpha * (1 - b / bands));
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }

  function drawBodies(ctx: CanvasRenderingContext2D) {
    // planets
    ctx.fillStyle = rgba(RGB.paper, 0.96);
    for (let p = 0; p < NPL; p++) {
      ctx.beginPath();
      ctx.arc(plx[p], ply[p], PLANETS[p].size, 0, Math.PI * 2);
      ctx.fill();
    }
    // the central mass
    ctx.beginPath();
    ctx.arc(cxS, cyS, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = rgba(RGB.paper, 1);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cxS, cyS, 13, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(RGB.paper, 0.2);
    ctx.stroke();
  }

  function render(ctx: CanvasRenderingContext2D) {
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;

    // particle trails, newest segment brightest
    let nInfl = 0;
    for (let i = 0; i < N; i++) nInfl += infl[i];
    for (let j = 0; j < K - 1; j++) {
      const sNew = ((ti - j + K) % K) * 2;
      const sOld = ((ti - j - 1 + K) % K) * 2;
      const a = 0.27 * Math.pow(1 - j / (K - 1), 1.25);
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        if (infl[i]) continue;
        const o = i * K * 2;
        ctx.moveTo(trail[o + sNew], trail[o + sNew + 1]);
        ctx.lineTo(trail[o + sOld], trail[o + sOld + 1]);
      }
      ctx.strokeStyle = rgba(RGB.paper, a);
      ctx.stroke();
      if (nInfl) {
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          if (!infl[i]) continue;
          const o = i * K * 2;
          ctx.moveTo(trail[o + sNew], trail[o + sNew + 1]);
          ctx.lineTo(trail[o + sOld], trail[o + sOld + 1]);
        }
        ctx.strokeStyle = rgba(RGB.violetHi, Math.min(1, a * 1.7));
        ctx.stroke();
      }
    }

    // heads
    ctx.beginPath();
    for (let i = 0; i < N; i++) if (!infl[i] && life[i] >= 1) ctx.rect(x[i] - 0.8, y[i] - 0.8, 1.6, 1.6);
    ctx.fillStyle = rgba(RGB.paper, 0.85);
    ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < N; i++) if (!infl[i] && life[i] < 1) ctx.rect(x[i] - 0.8, y[i] - 0.8, 1.6, 1.6);
    ctx.fillStyle = rgba(RGB.paper, 0.32);
    ctx.fill();
    if (nInfl) {
      ctx.beginPath();
      for (let i = 0; i < N; i++) if (infl[i]) ctx.rect(x[i] - 1, y[i] - 1, 2, 2);
      ctx.fillStyle = rgba(RGB.violetHi, 1);
      ctx.fill();
    }

    // the planets' orbits sit above the dust so the bodies read as bodies
    drawPlanetTrails(ctx, 0.55);
    drawBodies(ctx);
    drawCursorMass(ctx);
  }

  /** the cursor mass: a violet well with its value */
  function drawCursorMass(ctx: CanvasRenderingContext2D) {
    if (cm <= 0.004) return;
    const k = Math.min(1, cm / M_PRESS);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(curX, curY, 7 + 13 * k, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(RGB.violet, 0.3 + 0.55 * k);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(curX, curY, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = rgba(RGB.violet, 1);
    ctx.fill();
    ctx.font = monoFont(10);
    ctx.fillStyle = rgba(RGB.violetHi, Math.min(1, cm * 9));
    ctx.textBaseline = "middle";
    const label = `m = ${cm.toFixed(2)} M`;
    const lx = curX + 12 + 13 * k;
    const tw = ctx.measureText(label).width;
    ctx.fillText(label, lx + tw > W - 6 ? curX - 12 - 13 * k - tw : lx, curY - 12);
  }

  /** reduced motion: a still "long exposure" of the same system */
  function renderLong(ctx: CanvasRenderingContext2D) {
    ctx.clearRect(0, 0, W, H);
    if (!longT) return;
    ctx.lineWidth = 1;
    const bands = 3;
    // particles already on their way out of the disc would read as scratches
    // in a still frame; leave them out of the exposure
    const keep2 = 1.15 * R * (1.15 * R);
    for (let i = 0; i < N; i++) {
      const dx = x[i] - cxS;
      const dy = y[i] - cyS;
      infl[i] = dx * dx + dy * dy > keep2 ? 1 : 0;
    }
    for (let b = 0; b < bands; b++) {
      const k0 = Math.floor((b * (KL - 1)) / bands);
      const k1 = Math.floor(((b + 1) * (KL - 1)) / bands);
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        if (infl[i]) continue;
        const o = i * KL * 2;
        for (let k = k0; k <= k1; k++) {
          const s = ((lti - k + KL) % KL) * 2;
          if (k === k0) ctx.moveTo(longT[o + s], longT[o + s + 1]);
          else ctx.lineTo(longT[o + s], longT[o + s + 1]);
        }
      }
      ctx.strokeStyle = rgba(RGB.paper, 0.22 * (1 - b / bands));
      ctx.stroke();
    }
    ctx.beginPath();
    for (let i = 0; i < N; i++) if (!infl[i]) ctx.rect(x[i] - 0.8, y[i] - 0.8, 1.6, 1.6);
    ctx.fillStyle = rgba(RGB.paper, 0.85);
    ctx.fill();
    drawPlanetTrails(ctx, 0.55);
    drawBodies(ctx);
    drawCursorMass(ctx);
  }

  function warm(frames: number) {
    const h = 1 / 60 / SUB;
    for (let f = 0; f < frames; f++) {
      for (let s = 0; s < SUB; s++) step(h);
      bounds(1 / 60);
      sample(2);
    }
  }

  function exposeLong() {
    if (!longT || longT.length !== N * KL * 2) longT = new Float32Array(N * KL * 2);
    for (let i = 0; i < N; i++) {
      const o = i * KL * 2;
      for (let k = 0; k < KL; k++) {
        longT[o + k * 2] = x[i];
        longT[o + k * 2 + 1] = y[i];
      }
    }
    const h = 1 / 120;
    for (let s = 1; s <= 600; s++) {
      step(h);
      bounds(h);
      if (s % 2 === 0) {
        // planets keep a long arc too
        pti = (pti + 1) % KP;
        for (let p = 0; p < NPL; p++) {
          const o = (p * KP + pti) * 2;
          plTrail[o] = plx[p];
          plTrail[o + 1] = ply[p];
          if (plLen[p] < KP) plLen[p]++;
        }
      }
      if (s % 4 === 0) {
        lti = (lti + 1) % KL;
        for (let i = 0; i < N; i++) {
          const o = (i * KL + lti) * 2;
          longT[o] = x[i];
          longT[o + 1] = y[i];
        }
      }
    }
  }

  function setup(s: CanvasSize & { reduced: boolean; pointer: Pointer }) {
    ctxRef = s.ctx;
    W = s.w;
    H = s.h;
    reduced = s.reduced;
    seenClicks = s.pointer.clicks;
    if (s.w < 80 || s.h < 80) {
      ready = false;
      return;
    }
    const phone = window.matchMedia("(max-width: 767.98px)").matches;
    const count = phone ? 420 : 600;
    if (count !== N) {
      N = count;
      x = new Float32Array(N);
      y = new Float32Array(N);
      vx = new Float32Array(N);
      vy = new Float32Array(N);
      life = new Float32Array(N);
      infl = new Uint8Array(N);
      trail = new Float32Array(N * K * 2);
    }
    if (elN) elN.textContent = `N = 5 + ${N}`;

    cxS = W / 2;
    cyS = H / 2 + 14;
    R = Math.min(W * 0.5, H * 0.5 - 14) * 0.9;
    GM = (4 * Math.PI * Math.PI * R * R * R) / (PERIOD_R * PERIOD_R);
    eS2 = 7 * 7;
    eP2 = 4.5 * 4.5;
    eC2 = 22 * 22;
    for (let p = 0; p < NPL; p++) gmP[p] = GM * PLANETS[p].m;
    cm = 0;
    longT = null;
    init();
    if (reduced) exposeLong();
    else warm(45);
    ready = true;
    shownE = "";
    hud();
  }

  function draw(f: Frame) {
    const { ctx, pointer } = f;
    ctxRef = ctx;
    W = f.w;
    H = f.h;
    if (!ready) {
      ctx.clearRect(0, 0, W, H);
      return;
    }
    if (f.reduced) {
      // still frame: a click / tap drops the mass there and re-exposes the plate
      if (pointer.clicks !== seenClicks) {
        seenClicks = pointer.clicks;
        curX = pointer.x;
        curY = pointer.y;
        cm = M_PRESS;
        init();
        exposeLong();
        shownE = "";
        hud();
      }
      renderLong(ctx);
      return;
    }
    const dt = f.dt;
    if (pointer.inside) {
      curX = pointer.x;
      curY = pointer.y;
    }
    const target = pointer.inside ? (pointer.down || pointer.type === "touch" ? M_PRESS : M_HOVER) : 0;
    cm += (target - cm) * damp(dt, target > cm ? 10 : 5);
    const h = Math.min(dt, 1 / 30) / SUB;
    for (let s = 0; s < SUB; s++) step(h);
    bounds(dt);
    sample(2);
    render(ctx);
    eClock += dt;
    if (eClock > 0.25) {
      eClock = 0;
      hud();
    }
  }

  return {
    setup,
    draw,
    setActive(v: boolean) {
      active = v;
    },
    reset() {
      if (!ready) return;
      cm = 0;
      init();
      if (reduced) exposeLong();
      else warm(45);
      shownE = "";
      hud();
      if (ctxRef && (reduced || !active)) {
        if (reduced) renderLong(ctxRef);
        else render(ctxRef);
      }
    },
    bindE(el: HTMLElement | null) {
      elE = el;
      shownE = "";
    },
    bindN(el: HTMLElement | null) {
      elN = el;
    },
  };
}

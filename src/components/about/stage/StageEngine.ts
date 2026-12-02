/**
 * STAGE ENGINE: the imperative heart of the /about particle film.
 *
 * Owns one THREE.Points (custom ShaderMaterial, additive), the nine
 * formations, the scroll → film mapping and the camera. React only creates it
 * and forwards R3F frames; nothing here touches React state, and the frame
 * loop only READS shared values (Lenis scroll, stageBus) — it never owns
 * scroll.
 *
 * Per frame: scroll → φ (damped, rate-limited) → (from, to, morph); when the
 * pair changes the aFrom / aTo buffers are refilled. Camera = pose(from) →
 * pose(to) by the eased morph, plus the opening dolly, pointer parallax and a
 * slow breathing drift.
 *
 * Three accents come from the page through stageBus:
 *   warp     a chapter fly-through: the camera lunges forward on a widening
 *            lens while the field streaks outward (a dolly zoom, so the
 *            formation keeps its place while space stretches around it)
 *   plate    chapter 02: the surface takes the mathematics of the plate in view
 *   preview  the chapter index holds the film on a formation of its choice
 * The film ignites once, when the page is first seen: every particle unfolds
 * from a single point (the clock starts after the page transition has opened).
 *
 * Reduced motion: frozen time, no camera drift / parallax / dolly / tracking,
 * no pointer displacement; formations snap per section behind a short opacity
 * dip (chapter 01 shows its final state, the lattice, never the CRT), and
 * frames render on demand only.
 */
import * as THREE from "three";
import type { RootState } from "@react-three/fiber";
import { ScrollTrigger } from "@/lib/gsap";
import { getLenis } from "@/components/system/SmoothScroll";
import { STAGE_SECTIONS, stageBus } from "./stageBus";
import { F, FORMATION_COUNT, FormationStore, KIND, NET_TILT, mulberry32 } from "./formations";
import { FRAGMENT, VERTEX } from "./shaders";
import {
  buildTimeline,
  FORMATION_SECTION,
  openingProgress,
  phiAt,
  revealAt,
  sectionProgress,
  type Box,
  type Timeline,
} from "./timeline";
import { lerpPose, makePose, poseFor, type PoseCtx } from "./poses";

export type Tier = "high" | "mid" | "low";
export const PARTICLES: Record<Tier, number> = { high: 26000, mid: 14000, low: 7000 };

/** Brightness per formation: opening .8 · title 1 · ch1 .9 · ch2 .45 (line drawings; more while the track travels) · starscale .7 · lazybull 1 · record .5 · next 1 */
const INTENSITY = [0.8, 1, 0.9, 0.9, 0.45, 0.7, 1, 1, 0.5, 1];
/** Share of violet-tinted particles per formation (≈ 8–12%). */
const ACCENT = [0.08, 0.05, 0.06, 0.09, 0.1, 0.08, 0.08, 0.08, 0.1, 0.1];
/**
 * Depth of field per formation (0 = everything sharp). Deep volumes get a real
 * lens (their near and far particles open into bokeh); flat drawings that
 * must read (blueprint, paths, distribution) stay sharp edge to edge.
 */
const LENS = [0.85, 0.9, 0.5, 0.6, 0.3, 0.2, 0, 0, 0.75, 0.6];
/** Reduced motion renders one frozen instant of the film. */
const FROZEN_TIME = 14;

const UP = new THREE.Vector3(0, 1, 0);

const damp = (cur: number, target: number, lambda: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const requestIdle = (cb: () => void): number =>
  typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(cb, { timeout: 1200 }) : window.setTimeout(cb, 90);
const cancelIdle = (h: number) => {
  if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(h);
  else window.clearTimeout(h);
};

function createUniforms() {
  return {
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uFromKind: { value: 0 },
    uToKind: { value: 1 },
    uPointer: { value: new THREE.Vector2() },
    uPointerAmt: { value: 0 },
    uPulse: { value: new THREE.Vector4() },
    uIntensity: { value: 0.8 },
    uOpacity: { value: 0 },
    uSize: { value: 2.2 },
    uPixelRatio: { value: 1 },
    uDist: { value: 10 },
    uGain: { value: 1 },
    uAspect: { value: 1.6 },
    uColorA: { value: new THREE.Color("#ecebe6") },
    uColorB: { value: new THREE.Color("#8b7bff") },
    uColorC: { value: new THREE.Color("#5fd394") },
    uAccentMix: { value: 0.08 },
    uFog: { value: new THREE.Vector2(10, 40) },
    uReveal: { value: 0 },
    uPathO: { value: new THREE.Vector3() },
    uPathT: { value: new THREE.Vector3(1, 0, 0) },
    uPathV: { value: new THREE.Vector3(0, 1, 0) },
    uPathP: { value: new THREE.Vector3(9.4, 0.16, 0.14) },
    uSurfW: { value: new THREE.Vector3(1, 0, 0) },
    uFocus: { value: [0, 0, 0, 0, 0] },
    uNetAge: { value: 0 },
    uNetTilt: { value: NET_TILT },
    uPlate: { value: 0 },
    uWarp: { value: 0 },
    uBoot: { value: 0 },
    uBootO: { value: new THREE.Vector3(0, -0.4, -4) },
    uLens: { value: 1 },
    uPointerVel: { value: new THREE.Vector2() },
  };
}
type Uniforms = ReturnType<typeof createUniforms>;

type Opts = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  invalidate: () => void;
  tier: Tier;
  reduced: boolean;
};

export class StageEngine {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly invalidate: () => void;
  private readonly reduced: boolean;
  private readonly n: number;
  private readonly finePointer: boolean;

  private store: FormationStore;
  private portrait: boolean;
  private readonly u: Uniforms;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly points: THREE.Points;
  private readonly aFrom: THREE.BufferAttribute;
  private readonly aTo: THREE.BufferAttribute;
  private readonly aTag: THREE.BufferAttribute;

  private timeline: Timeline | null = null;
  private pairK = -1;
  private phi = 0;
  private reveal = 0;
  private snapped = false;
  private time = 0;
  private readonly bornAt = performance.now();
  /** when the viewer first saw the page (-1 while the page transition still covers it) */
  private bootAt = -1;
  private warp = 0;
  private trail = 0;
  private plate = 0;
  private plateSnapped = false;
  private dim = 1;
  private readonly focus = [0, 0, 0, 0, 0];
  private netAge = 0;
  private readonly pointerTarget = new THREE.Vector2();
  private readonly pointerCur = new THREE.Vector2();
  private readonly pointerPrev = new THREE.Vector2();
  private readonly pointerVel = new THREE.Vector2();
  private pointerInside = false;
  private pointerAmt = 0;
  private pulseAt = -1e9;
  private pulseStrength = 0;
  // reduced motion: the formation on screen + the opacity dip that swaps it
  private shown = -1;
  private dipAt = -1;
  private dipSwapped = false;

  private readonly poseA = makePose();
  private readonly poseB = makePose();
  private readonly pose = makePose();
  private readonly ctx: PoseCtx = { aspect: 1.6, portrait: false, prog: 0, track: 0, reveal: 0, open: 0, plate: 0 };
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();

  private measureTimer = 0;
  private idleHandle = 0;
  private readonly ro: ResizeObserver | null;
  private readonly trigger: ScrollTrigger | null;
  private readonly offPulse: () => void;
  private disposed = false;

  constructor(o: Opts) {
    this.scene = o.scene;
    this.camera = o.camera;
    this.invalidate = o.invalidate;
    this.reduced = o.reduced;
    this.n = PARTICLES[o.tier];
    this.finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    this.portrait = window.innerWidth / Math.max(1, window.innerHeight) < 0.82;
    this.store = new FormationStore(this.n, this.portrait);

    const n = this.n;
    this.u = createUniforms();
    this.applyPathFrame();
    this.aFrom = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aTo = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aTag = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    const seeds = new Float32Array(n * 4);
    const rand = mulberry32(0xa11ce);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();

    this.geometry = new THREE.BufferGeometry();
    // `position` shares aTo's buffer: three needs it for the draw count only.
    this.geometry.setAttribute("position", this.aTo);
    this.geometry.setAttribute("aFrom", this.aFrom);
    this.geometry.setAttribute("aTo", this.aTo);
    this.geometry.setAttribute("aTag", this.aTag);
    this.geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));

    this.material = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    ScrollTrigger.addEventListener("refresh", this.measure);
    window.addEventListener("resize", this.scheduleMeasure, { passive: true });
    this.ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(this.scheduleMeasure) : null;
    this.ro?.observe(document.body);
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    window.addEventListener("mouseout", this.onMouseOut, { passive: true });
    window.addEventListener("blur", this.onBlur);
    this.offPulse = stageBus.onPulse(this.onPulse);
    // Reduced motion renders on demand: let ScrollTrigger (not a private loop) wake it.
    this.trigger = this.reduced ? ScrollTrigger.create({ start: 0, end: "max", onUpdate: () => this.invalidate() }) : null;

    stageBus.particles = this.n;
    this.measure();
    this.schedulePrefetch();
    this.retitle();
  }

  /* ---------------------------------------------------------------- frame */

  frame(state: RootState, delta: number) {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(Math.max(delta, 0), 0.25);
    const dtA = Math.min(dt, 1 / 20);
    const u = this.u;
    const aspect = state.size.width / Math.max(1, state.size.height);
    const portrait = aspect < 0.82;
    if (portrait !== this.portrait) this.rebuild(portrait);

    if (!this.reduced) this.time += dtA;
    const t = this.reduced ? FROZEN_TIME : this.time;
    // The film's clock starts when the page is actually seen: a route change
    // arrives under the power-cycle overlay (html.is-transitioning).
    if (this.bootAt < 0) {
      const covered = document.documentElement.classList.contains("is-transitioning");
      if (!covered || now - this.bornAt > 4000) this.bootAt = now;
    }
    const life = this.bootAt < 0 ? 0 : (now - this.bootAt) / 1000;

    // scroll → film
    const vh = window.innerHeight;
    const scroll = getLenis()?.animatedScroll ?? window.scrollY;
    const s = scroll + vh * 0.5;
    const tl = this.timeline;
    // the chapter index can hold the film on a formation of its choice
    const preview = stageBus.preview;
    const held = preview >= 0;
    const phiT = held ? Math.min(preview, FORMATION_COUNT - 1) : tl ? phiAt(tl, s) : 0;

    let k: number;
    let mt: number;
    let opacity: number;
    let wake = false;
    /** how fast the film is morphing, in formations per second */
    let flight = 0;
    if (this.reduced) {
      // Stills only. The CRT exists to be carried off by the camera; held
      // still it would sit under the title card's type. So, like the DOM, the
      // reduced film keeps the dust behind the title and cuts straight to the
      // chapter's final state (the lattice).
      let target = Math.round(phiT);
      if (target === F.screen || target === F.title) target = F.dust;
      const dip = this.stepReduced(target, now);
      k = Math.min(this.shown, FORMATION_COUNT - 2);
      mt = this.shown > k ? 1 : 0;
      opacity = dip * smoothstep(0, 0.45, life);
      this.reveal = 1;
      wake = this.dipAt >= 0 || life < 0.6;
    } else {
      const revT = held ? 1 : tl ? revealAt(tl, s) : 0;
      if (!this.snapped && tl) {
        this.phi = phiT;
        this.reveal = revT;
        this.snapped = true;
      }
      // previews scrub the film quickly: the index is browsed, not watched
      let next = damp(this.phi, phiT, held ? 5.2 : 3.6, dt);
      const maxStep = (held ? 7 : 2.6) * dt;
      if (Math.abs(next - this.phi) > maxStep) next = this.phi + Math.sign(next - this.phi) * maxStep;
      flight = dt > 0 ? Math.abs(next - this.phi) / dt : 0;
      this.phi = next;
      this.reveal = damp(this.reveal, revT, 4.5, dt);
      k = Math.min(Math.max(Math.floor(this.phi), 0), FORMATION_COUNT - 2);
      mt = clamp01(this.phi - k);
      if (k !== this.pairK) this.setPair(k);
      opacity = smoothstep(0, 0.6, life);
    }
    const e = easeInOutCubic(mt);
    u.uMorph.value = mt;

    // camera: pose(from) → pose(to)
    // chapter 02: which plate's mathematics the surface shows
    const plateT = Math.min(4, Math.max(0, stageBus.plate));
    const plateWas = this.plate;
    if (this.reduced || !this.plateSnapped) {
      this.plate = plateT;
      this.plateSnapped = true;
    } else {
      this.plate = damp(this.plate, plateT, 4.2, dt);
    }
    const plateFlight = dt > 0 ? Math.abs(this.plate - plateWas) / dt : 0;
    u.uPlate.value = this.plate;

    const ctx = this.ctx;
    const live = !this.reduced && tl !== null && !held;
    ctx.aspect = aspect;
    ctx.portrait = portrait;
    ctx.reveal = this.reveal;
    ctx.plate = this.plate;
    ctx.open = live ? openingProgress(tl, s) : 0;
    // reduced motion: every pose is a still (mid-section, untracked)
    const secA = FORMATION_SECTION[k];
    const secB = FORMATION_SECTION[k + 1];
    ctx.prog = live ? sectionProgress(tl, secA, s) : 0.5;
    ctx.track = live ? (s - tl.start[secA]) / tl.vh : 0;
    poseFor(KIND[k], ctx, this.poseA);
    ctx.prog = live ? sectionProgress(tl, secB, s) : 0.5;
    ctx.track = live ? (s - tl.start[secB]) / tl.vh : 0;
    poseFor(KIND[k + 1], ctx, this.poseB);
    const pose = this.pose;
    lerpPose(this.poseA, this.poseB, e, pose);

    const cam = this.camera;
    cam.position.copy(pose.pos);
    if (!this.reduced) {
      // opening dolly: glide in from far back over the first seconds
      const back = 9 * Math.pow(1 - clamp01((life - 0.1) / 5.2), 3);
      this.fwd.subVectors(pose.target, pose.pos).normalize();
      cam.position.addScaledVector(this.fwd, -back);
      // pointer parallax (±0.25 units, damped) + breathing
      this.pointerCur.x = damp(this.pointerCur.x, this.pointerInside ? this.pointerTarget.x : 0, 2.2, dt);
      this.pointerCur.y = damp(this.pointerCur.y, this.pointerInside ? this.pointerTarget.y : 0, 2.2, dt);
      this.right.crossVectors(this.fwd, UP).normalize();
      this.camUp.crossVectors(this.right, this.fwd);
      cam.position.addScaledVector(this.right, this.pointerCur.x * 0.25).addScaledVector(this.camUp, this.pointerCur.y * 0.18);
      cam.position.x += Math.sin(t * 0.21) * 0.05 + Math.sin(t * 0.093 + 1.3) * 0.04;
      cam.position.y += Math.sin(t * 0.17 + 0.4) * 0.04;
      cam.position.z += Math.sin(t * 0.11 + 2.0) * 0.07;
    }
    // fly-through: a lunge toward the formation on a widening lens (a dolly
    // zoom: the formation holds its place while the space around it stretches)
    this.warp = this.reduced ? 0 : damp(this.warp, clamp01(stageBus.warp), 5.5, dt);
    const warp = this.warp;
    if (warp > 1e-4) {
      this.fwd.subVectors(pose.target, cam.position);
      const reach = this.fwd.length();
      cam.position.addScaledVector(this.fwd.normalize(), reach * 0.34 * warp);
    }
    cam.lookAt(pose.target);
    const fov = pose.fov + 15 * warp;
    if (Math.abs(cam.fov - fov) > 1e-3) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }

    // uniforms
    u.uTime.value = t;
    u.uAspect.value = aspect;
    u.uPixelRatio.value = state.viewport.dpr;
    u.uSize.value = this.n <= 8000 ? 2.3 : this.n <= 15000 ? 2.05 : 1.85;
    u.uGain.value = this.n <= 8000 ? 1.45 : this.n <= 15000 ? 1.15 : 1;
    u.uDist.value = pose.pos.distanceTo(pose.target);
    u.uAccentMix.value = ACCENT[k] + (ACCENT[k + 1] - ACCENT[k]) * e;
    // phones carry fewer, larger particles: half the lens keeps them from turning to fog
    u.uLens.value = (LENS[k] + (LENS[k + 1] - LENS[k]) * e) * (this.n <= 8000 ? 0.5 : 1);
    u.uFog.value.set(pose.fogNear, pose.fogFar);
    u.uReveal.value = this.reveal;
    u.uWarp.value = warp;
    // ignition: 0 → 1 over the first seconds, from a point ahead of the camera
    u.uBoot.value = this.reduced ? 1 : clamp01((life - 0.12) / 2.9);
    if (u.uBoot.value < 1) {
      u.uBootO.value.copy(pose.target);
      wake = true;
    }

    const ph = t / 9;
    const i0 = Math.floor(ph) % 3;
    const sf = smoothstep(0.62, 1, ph - Math.floor(ph));
    u.uSurfW.value.set(0, 0, 0).setComponent(i0, 1 - sf).setComponent((i0 + 1) % 3, sf);

    for (let i = 0; i < 5; i++) {
      const target = stageBus.focus === i ? 1 : 0;
      this.focus[i] = this.reduced ? target : damp(this.focus[i], target, 3.2, dt);
      u.uFocus.value[i] = this.focus[i];
    }
    if (!this.reduced && this.phi > F.constellation - 0.5) this.netAge += dtA;
    u.uNetAge.value = this.reduced ? 20 : this.netAge;

    this.pointerAmt = damp(this.pointerAmt, !this.reduced && this.finePointer && this.pointerInside ? 1 : 0, 3, dt);
    u.uPointer.value.copy(this.pointerCur);
    u.uPointerAmt.value = this.pointerAmt;
    // the cursor's velocity (ndc / s), smoothed: the field is dragged along its path
    if (dt > 0) {
      const vx = (this.pointerCur.x - this.pointerPrev.x) / dt;
      const vy = (this.pointerCur.y - this.pointerPrev.y) / dt;
      this.pointerVel.x = damp(this.pointerVel.x, vx, 9, dt);
      this.pointerVel.y = damp(this.pointerVel.y, vy, 9, dt);
    }
    this.pointerPrev.copy(this.pointerCur);
    u.uPointerVel.value.copy(this.pointerVel);

    const age = (now - this.pulseAt) / 1000;
    let bump = 1;
    if (this.reduced) {
      // no shockwave under reduced motion: a brief brightness swell only
      u.uPulse.value.set(0, 0, 0, 0);
      if (age < 1.2) {
        bump = 1 + 0.3 * this.pulseStrength * Math.exp(-age * 3);
        wake = true;
      }
    } else {
      u.uPulse.value.set(0, 0, age < 3.2 ? this.pulseStrength * Math.exp(-age * 1.1) : 0, age);
    }

    // the shutter: open while the film is in flight, closed at rest (TrailEffect)
    const booting = u.uBoot.value < 1 ? 0.9 : 0;
    const struck = age < 1.4 ? this.pulseStrength * 0.7 * (1 - age / 1.4) : 0;
    const trailT = this.reduced
      ? 0
      : clamp01(Math.max(warp * 1.1, Math.min(1, flight * 0.75), Math.min(1, plateFlight * 0.9), booting, struck));
    // opens fast, closes slowly: the tail outlives the move
    this.trail = damp(this.trail, trailT, trailT > this.trail ? 9 : 2.2, dt);
    stageBus.trail = this.trail;

    // while the index holds the film, the film is the subject: full brightness
    const dimT = held ? 1 : clamp01(stageBus.dim);
    this.dim = this.reduced ? dimT : damp(this.dim, dimT, 3, dt);
    let intensity = INTENSITY[k] + (INTENSITY[k + 1] - INTENSITY[k]) * e;
    // chapter 02: the film recedes while a plate is read and comes forward
    // while the track travels, so one mathematics turning into the next is
    // the transition between plates
    const surfaceShare = k === F.surface ? 1 - e : k + 1 === F.surface ? e : 0;
    if (surfaceShare > 0) {
      const f = this.plate - Math.floor(this.plate);
      intensity += 0.5 * surfaceShare * (1 - Math.abs(2 * f - 1));
    }
    if (held) intensity = Math.max(intensity, 0.85);
    u.uIntensity.value = intensity * this.dim * bump;
    u.uOpacity.value = opacity;

    if (wake) this.invalidate();
  }

  /* ------------------------------------------------------------- helpers */

  private setPair(k: number) {
    const A = this.store.get(k);
    const B = this.store.get(k + 1);
    (this.aFrom.array as Float32Array).set(A.pos);
    (this.aTo.array as Float32Array).set(B.pos);
    const tg = this.aTag.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      tg[i * 2] = A.tag[i];
      tg[i * 2 + 1] = B.tag[i];
    }
    this.aFrom.needsUpdate = true;
    this.aTo.needsUpdate = true;
    this.aTag.needsUpdate = true;
    this.u.uFromKind.value = KIND[k];
    this.u.uToKind.value = KIND[k + 1];
    this.pairK = k;
  }

  /** Reduced motion: hold one formation; swap behind a short opacity dip. */
  private stepReduced(target: number, now: number): number {
    if (this.shown < 0) {
      this.show(target);
      return 1;
    }
    if (this.dipAt < 0) {
      if (target === this.shown) return 1;
      this.dipAt = now;
      this.dipSwapped = false;
    }
    const a = (now - this.dipAt) / 1000;
    const OUT = 0.16;
    const IN = 0.3;
    if (a < OUT) return 1 - a / OUT;
    if (!this.dipSwapped) {
      this.show(target);
      this.dipSwapped = true;
    }
    if (a >= OUT + IN) {
      // the scroll moved on during the dip (a fast scroll or a chapter jump):
      // dip again rather than resting on a stale formation (frames are on demand)
      this.dipAt = target === this.shown ? -1 : now;
      this.dipSwapped = false;
      return 1;
    }
    return (a - OUT) / IN;
  }

  private show(f: number) {
    const k = Math.min(f, FORMATION_COUNT - 2);
    if (k !== this.pairK) this.setPair(k);
    this.shown = f;
  }

  private rebuild(portrait: boolean) {
    this.portrait = portrait;
    this.store = new FormationStore(this.n, portrait);
    this.applyPathFrame();
    this.pairK = -1;
    this.shown = -1;
    this.dipAt = -1;
    this.schedulePrefetch();
    this.retitle();
  }

  private applyPathFrame() {
    const pf = this.store.pathFrame;
    this.u.uPathO.value.set(pf.origin[0], pf.origin[1], pf.origin[2]);
    this.u.uPathT.value.set(pf.tAxis[0], pf.tAxis[1], pf.tAxis[2]);
    this.u.uPathV.value.set(pf.vAxis[0], pf.vAxis[1], pf.vAxis[2]);
    this.u.uPathP.value.set(pf.len, pf.drift, pf.minSpread);
  }

  /**
   * The title card is sampled from the page's display face. If that face was
   * not in yet when the card was first built (it is needed for the very first
   * pair), build it again once it is.
   */
  private retitle() {
    const fonts = document.fonts;
    if (!fonts) return;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-host-grotesk").trim();
    if (!family) return;
    const face = `500 160px ${family}`;
    if (fonts.check(face)) return;
    const store = this.store;
    fonts
      .load(face)
      .then(() => {
        if (this.disposed || store !== this.store) return;
        store.drop(F.title);
        if (this.pairK === F.title || this.pairK + 1 === F.title) this.setPair(this.pairK);
        this.invalidate();
      })
      .catch(() => {});
  }

  /** Build the formations not needed yet while the main thread is idle. */
  private schedulePrefetch() {
    if (this.idleHandle) cancelIdle(this.idleHandle);
    const store = this.store;
    const run = () => {
      this.idleHandle = 0;
      if (this.disposed || store !== this.store) return;
      if (store.buildNext()) this.idleHandle = requestIdle(run);
    };
    this.idleHandle = requestIdle(run);
  }

  /** Re-read every stage section's document offset (pin spacers included). */
  private measure = () => {
    if (this.disposed) return;
    const sy = window.scrollY;
    const boxes: Box[] = STAGE_SECTIONS.map((id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const parent = el.parentElement;
      const host = parent && parent.classList.contains("pin-spacer") ? parent : el;
      const r = host.getBoundingClientRect();
      return { top: r.top + sy, height: r.height };
    });
    this.timeline = buildTimeline(boxes, window.innerHeight, document.documentElement.scrollHeight);
    this.invalidate();
  };

  private scheduleMeasure = () => {
    window.clearTimeout(this.measureTimer);
    this.measureTimer = window.setTimeout(this.measure, 140);
  };

  private onPointerMove = (e: PointerEvent) => {
    const x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const y = 1 - (e.clientY / Math.max(1, window.innerHeight)) * 2;
    stageBus.pointer.x = x;
    stageBus.pointer.y = y;
    if (e.pointerType === "mouse" || e.pointerType === "pen") {
      this.pointerTarget.set(x, y);
      this.pointerInside = true;
    }
  };

  private onMouseOut = (e: MouseEvent) => {
    if (!e.relatedTarget) this.pointerInside = false;
  };

  private onBlur = () => {
    this.pointerInside = false;
  };

  private onPulse = (strength: number) => {
    this.pulseAt = performance.now();
    this.pulseStrength = Math.min(1.5, Math.max(0, strength));
    this.invalidate();
  };

  dispose() {
    this.disposed = true;
    ScrollTrigger.removeEventListener("refresh", this.measure);
    window.removeEventListener("resize", this.scheduleMeasure);
    this.ro?.disconnect();
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("mouseout", this.onMouseOut);
    window.removeEventListener("blur", this.onBlur);
    this.offPulse();
    stageBus.particles = 0;
    stageBus.trail = 0;
    this.trigger?.kill();
    window.clearTimeout(this.measureTimer);
    if (this.idleHandle) cancelIdle(this.idleHandle);
    this.scene.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();
  }
}

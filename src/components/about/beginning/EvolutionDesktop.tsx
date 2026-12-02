"use client";

/**
 * Chapter 01 · "The Evolution" (desktop, ≥1024px).
 *
 * One pinned viewport, one scrubbed GSAP timeline, one DOM "device" whose
 * contents evolve through the four stages of `beginning.stages`:
 *
 *   t₀  a 4:3 CRT powers on and types `beginning.firstSession`
 *   t₁  the CRT powers off, the body stretches to 16:10, the bezel thins and
 *       a code editor boots: a real BFS is typed, the test panel passes
 *   t₂  the editor slides into one pane, a browser assembles a wireframe
 *   t₃  the panes re-tile, a chart and a terminal fly in from depth, the
 *       (synthetic) simulation runs, the whole environment tilts in 3D
 *
 * The timeline only tweens a plain state object `S`; one `apply()` per frame
 * writes styles through a caching writer (no React state, no layout reads).
 * The stage text column + timeline rail crossfade on stage change (time
 * based, so text never freezes half-faded when the user stops scrolling).
 *
 * Geometry never moves a box's layout origin: every moving box keeps its
 * FINAL top-left in layout and is offset by a transform, and only its far
 * edges (size) are animated. Size changes are not layout shifts, so the
 * morph and the re-tiling register no CLS. Sizes still animate where the
 * content genuinely reflows: the bezel thins (border widths, radii), the
 * editor narrows into a pane (its status bar / test panel follow the edge)
 * and the browser re-flows its site to a smaller viewport (its live px
 * readout is the point).
 *
 * Static markup = the FINAL environment + the full stage list. That is what
 * reduced-motion (and no-JS) visitors get; the pinned mode is layered on by
 * gsap.matchMedia and fully reverted when the media conditions change.
 */
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { scrollToTarget } from "@/components/system/SmoothScroll";
import { stageBus } from "@/components/about/stage/stageBus";
import { beginning } from "@/content/story";
import { BFS_LINES } from "./code";
import {
  applyCrt,
  applyEditor,
  applyTerminal,
  applyWireframe,
  crtEls,
  crtSchedule,
  editorEls,
  termEls,
  wireframeEls,
} from "./drive";
import { C, clamp01, makeWriter, mixHex, r3, splitMarker, u } from "./kit";
import {
  BrowserPane,
  ChartPane,
  CrtChin,
  CrtLayer,
  EditorPane,
  Marker,
  REPLAY_S,
  RESAMPLE_EVENT,
  SessionTranscript,
  TerminalPane,
} from "./parts";
import { makeChartState, type ChartState } from "./synth";

type Rect = readonly [number, number, number, number];

/** Pane rects (% of the workspace) per stage. The editor is always anchored top-left. */
const R = {
  ed1: [0, 0, 100, 100],
  ed2: [0, 0, 49.7, 100],
  ed3: [0, 0, 35.7, 100],
  br1: [100.8, 0, 49.7, 100],
  br2: [50.3, 0, 49.7, 100],
  br3: [36.3, 57.8, 31.55, 42.2],
  ch3: [36.3, 0, 63.7, 57],
  tm3: [68.45, 57.8, 31.55, 42.2],
} as const satisfies Record<string, Rect>;

const rectStyle = (r: Rect) => ({ left: `${r[0]}%`, top: `${r[1]}%`, width: `${r[2]}%`, height: `${r[3]}%` });

/** Body geometry in device units (1000 × 625): the 4:3 CRT and the modern display. */
const BODY = {
  crt: { shL: 11, shR: 11, shRad: 36, rcT: 34, rcS: 36, rcB: 76, rcRad: 26, rcBw: 8, glIn: 3, glRx: 20, glRy: 26 },
  now: { shL: 0, shR: 0, shRad: 12, rcT: 7, rcS: 7, rcB: 7, rcRad: 7, rcBw: 1, glIn: 0, glRx: 5, glRy: 5 },
};

/** Scroll distance of the pin, in viewport heights. */
const PIN_VH = 2.7;
/** How far the particle film recedes while the device is on stage. */
const DIM = 0.42;
/** Workspace inset inside the glass (device units). */
const WS_PAD = 6;
/** Workspace width (device units) in the modern state. */
const WS_NOW = 1000 - 2 * (BODY.now.rcS + BODY.now.rcBw + BODY.now.glIn + WS_PAD);
/**
 * The glass is a sibling of the recess (not its child), inset from the shell
 * by the recess inset + bevel + gap, so a thinning bevel never moves its
 * layout origin. These are its final insets (device units).
 */
const GLASS_NOW = {
  s: BODY.now.rcS + BODY.now.rcBw + BODY.now.glIn,
  t: BODY.now.rcT + BODY.now.rcBw + BODY.now.glIn,
  b: BODY.now.rcB + BODY.now.rcBw + BODY.now.glIn,
};

const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

/**
 * True while GSAP is reverting a context. Untyped, but it is exactly how
 * GSAP's own plugins (CSSPlugin, DrawSVG, MotionPath…) detect a revert.
 */
const reverting: () => unknown =
  (gsap.core as unknown as { reverting?: () => unknown }).reverting ?? (() => false);

export default function EvolutionDesktop() {
  const root = useRef<HTMLDivElement>(null);
  const chart = useRef<ChartState>(makeChartState());
  const jumpRef = useRef<(i: number) => void>(() => {});
  const stages = beginning.stages;

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const q = (n: string) => el.querySelector<HTMLElement>(`[data-evo="${n}"]`);
      const qa = (n: string) => Array.from(el.querySelectorAll<HTMLElement>(`[data-evo="${n}"]`));

      const device = q("device");
      const brW = q("br-w");
      if (!device) return;

      // The browser pane shows its own live width (real CSS px of the pane).
      let devicePx = device.offsetWidth;
      let live: (() => void) | null = null;
      const staticWidth = () => {
        if (brW) brW.textContent = `${Math.round((devicePx / 1000) * WS_NOW * (R.br3[2] / 100))} px`;
      };
      const ro = new ResizeObserver((entries) => {
        devicePx = entries[0]?.contentRect.width ?? devicePx;
        if (live) live();
        else staticWidth();
      });
      ro.observe(device);
      staticWidth();

      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", (_ctx, contextSafe) => {
        const safe = <F extends (...args: never[]) => unknown>(f: F): F => (contextSafe ? (contextSafe(f) as F) : f);
        const W = makeWriter();

        const scene = q("scene")!;
        const shell = q("shell")!;
        const recess = q("recess")!;
        const glass = q("glass")!;
        const chin = q("chin")!;
        const led = q("chin-led")!;
        const crt = q("crt")!;
        const crtLine = q("crt-line")!;
        const ws = q("ws")!;
        const ed = q("ed")!;
        const br = q("br")!;
        const ch = q("ch")!;
        const tm = q("tm")!;
        const chartBtn = ch.querySelector<HTMLButtonElement>("button");
        const lines = beginning.firstSession;
        const crtE = crtEls(crt, lines);
        const edE = editorEls(ed);
        const wf = wireframeEls(br);
        const tmE = termEls(tm);
        const railFill = q("rail-fill");
        const tRead = q("t-read");
        const odo = q("odo");
        const railBtns = qa("rail-btn");
        const items = qa("stage");
        const partsOf = (i: number) => Array.from(items[i]?.querySelectorAll<HTMLElement>('[data-evo="stage-part"]') ?? []);

        el.dataset.mode = "pinned";

        /* ---------------- state (t₀) ---------------- */
        const S: Record<string, number> = {
          ...BODY.crt,
          tone: 0,
          led: 0,
          crtOn: 0.008,
          crtW: 0,
          crtOp: 1,
          line: 0,
          lineW: 0,
          ws: 0,
          edW: R.ed1[2],
          brL: R.br1[0],
          brT: R.br1[1],
          brW: R.br1[2],
          brH: R.br1[3],
          brOp: 0,
          code: 0,
          test: 0,
          wf: 0,
          chZ: 0,
          tmZ: 0,
          chReveal: 0,
          tmCmd: 0,
          tmL2: 0,
          sim: 0,
          done: 0,
          rx: 0,
          ry: 0,
          sc: 1,
          t: 0,
        };
        lines.forEach((_, i) => (S[`c${i}`] = 0));

        const pct = (n: number) => `${r3(n)}%`;
        const r2 = (n: number) => Math.round(n * 100) / 100;
        /**
         * Place a box by its four visual insets (device units) inside its
         * parent while its layout top-left stays at its final `at` insets
         * (authored in the markup, never written): the offset is a transform,
         * the size comes from the far insets.
         */
        const place = (node: HTMLElement, at: { s: number; t: number }, l: number, t: number, r: number, b: number) => {
          const dx = r2(l - at.s);
          const dy = r2(t - at.t);
          W.set(node, "right", u(r + dx));
          W.set(node, "bottom", u(b + dy));
          W.set(node, "transform", dx || dy ? `translate(${u(dx)}, ${u(dy)})` : "none");
        };
        const fly = (node: HTMLElement, p: number) => {
          const k = 1 - p;
          W.set(node, "opacity", `${r3(clamp01(p * 1.6))}`);
          W.set(node, "visibility", p <= 0.001 ? "hidden" : "visible");
          W.set(node, "transform", p >= 1 ? "none" : `translate3d(0, ${r3(k * 7)}%, ${r3(-k * 900)}px)`);
        };

        let replaying = false;
        let chartTab = 0;
        const apply = () => {
          /* body: 4:3 CRT → 16:10 display; depth from tone steps only.
             Shell: layout left stays at its final 0, the CRT's side inset is
             a translate, the right inset carries the width. */
          const shDx = r2((S.shL - BODY.now.shL) * 10);
          W.set(shell, "right", pct(S.shR + S.shL - BODY.now.shL));
          W.set(shell, "transform", shDx ? `translateX(${u(shDx)})` : "none");
          W.set(shell, "border-radius", u(S.shRad));
          W.set(shell, "background-color", mixHex(C.shellCrt, C.shellNow, S.tone));
          place(recess, { s: BODY.now.rcS, t: BODY.now.rcT }, S.rcS, S.rcT, S.rcS, S.rcB);
          W.set(recess, "border-radius", u(S.rcRad));
          W.set(recess, "border-width", u(S.rcBw));
          W.set(recess, "border-top-color", mixHex(C.bevelTop, C.recessNow, S.tone));
          W.set(recess, "border-left-color", mixHex(C.bevelSide, C.recessNow, S.tone));
          W.set(recess, "border-right-color", mixHex(C.bevelSide, C.recessNow, S.tone));
          W.set(recess, "border-bottom-color", mixHex(C.bevelBottom, C.recessNow, S.tone));
          W.set(recess, "background-color", mixHex(C.recessCrt, C.recessNow, S.tone));
          const gIn = S.rcBw + S.glIn;
          place(glass, GLASS_NOW, S.rcS + gIn, S.rcT + gIn, S.rcS + gIn, S.rcB + gIn);
          W.set(glass, "border-radius", `${u(S.glRx)} / ${u(S.glRy)}`);
          W.set(glass, "background-color", mixHex(C.glassCrt, C.void, S.tone));
          W.set(chin, "opacity", `${r3(clamp01(1 - S.tone * 2.5))}`);
          W.set(led, "opacity", `${r3(0.18 + 0.82 * S.led)}`);

          /* CRT power + phosphor */
          W.set(crt, "opacity", `${r3(S.crtOp)}`);
          W.set(crt, "visibility", S.crtOp <= 0 ? "hidden" : "visible");
          W.set(crt, "transform", `scale(${r3(S.crtW)}, ${r3(S.crtOn)})`);
          W.set(crtLine, "opacity", `${r3(S.line)}`);
          W.set(crtLine, "transform", `scaleX(${r3(S.lineW)})`);
          applyCrt(W, crtE, (i) => S[`c${i}`]);

          /* workspace. The editor is anchored top-left: only its width moves
             (its status bar and test panel re-lay out to the pane). The
             browser keeps its final top-left in layout and travels by a
             translate in % of its own box; its size re-flows the site. */
          W.set(ws, "opacity", `${r3(S.ws)}`);
          W.set(ws, "visibility", S.ws <= 0 ? "hidden" : "visible");
          W.set(ed, "width", pct(S.edW));
          W.set(br, "width", pct(S.brW));
          W.set(br, "height", pct(S.brH));
          const bx = r3(((S.brL - R.br3[0]) / S.brW) * 100);
          const by = r3(((S.brT - R.br3[1]) / S.brH) * 100);
          W.set(br, "transform", bx || by ? `translate(${bx}%, ${by}%)` : "none");
          W.set(br, "opacity", `${r3(S.brOp)}`);
          W.set(br, "visibility", S.brOp <= 0 ? "hidden" : "visible");
          const wsU = 1000 - 10 * (S.shL + S.shR) - 2 * (S.rcS + S.rcBw + S.glIn + WS_PAD);
          W.text(brW, `${Math.round((devicePx / 1000) * wsU * (S.brW / 100))} px`);

          /* editor: type the function, line by line, after the indent */
          applyEditor(W, edE, S.code, S.test);
          /* wireframe assembles block by block */
          applyWireframe(W, wf, S.wf);

          /* t₃ panes from depth. The chart is a button: it only joins the tab
             order once it has fully arrived (never focused half-faded). */
          fly(ch, S.chZ);
          fly(tm, S.tmZ);
          const tab = S.chZ >= 1 ? 0 : -1;
          if (chartBtn && tab !== chartTab) {
            chartTab = tab;
            chartBtn.tabIndex = tab;
          }
          if (!replaying) applyTerminal(W, tmE, { cmd: S.tmCmd, started: S.tmL2, sim: S.sim, done: S.done });
          const cs = chart.current;
          cs.visible = S.chZ > 0.002;
          cs.reveal = S.chReveal;
          cs.sim = S.sim;

          /* the environment tilts */
          const tilted = S.rx !== 0 || S.ry !== 0 || S.sc !== 1;
          W.set(
            device,
            "transform",
            tilted ? `rotateX(${r3(S.rx)}deg) rotateY(${r3(S.ry)}deg) scale(${r3(S.sc)})` : "none",
          );

          /* rail: continuous t ∈ [0, 3]; t₃ sits at 75% (the rest is the future) */
          W.set(railFill, "transform", `scaleX(${r3(S.t / stages.length)})`);
          W.text(tRead, `t = ${S.t.toFixed(2)}`);
        };
        live = apply;

        /* ---------------- stage text + rail state ---------------- */
        items.forEach((_, i) => gsap.set(partsOf(i), { opacity: i === 0 ? 1 : 0, y: 0 }));
        gsap.set(odo, { yPercent: 0 });
        let current = 0;
        const markStage = (k: number) => {
          el.dataset.hint = k === stages.length - 1 ? "chart" : "scroll";
          railBtns.forEach((b, i) => {
            b.dataset.state = i < k ? "past" : i === k ? "active" : "future";
            if (i === k) b.setAttribute("aria-current", "step");
            else b.removeAttribute("aria-current");
          });
        };
        markStage(0);

        const show = safe((k: number) => {
          if (k === current) return;
          const prev = current;
          current = k;
          gsap.to(partsOf(prev), {
            opacity: 0,
            y: -14,
            duration: 0.32,
            ease: "power2.in",
            stagger: 0.03,
            overwrite: true,
          });
          gsap.fromTo(
            partsOf(k),
            { opacity: 0, y: 20 },
            { opacity: 1, y: 0, duration: 0.95, ease: "glide", stagger: 0.075, delay: 0.18, overwrite: true },
          );
          gsap.to(odo, { yPercent: (-100 * k) / stages.length, duration: 0.9, ease: "glide", overwrite: true });
          const label = items[k]?.querySelector<HTMLElement>('[data-evo="stage-label"]');
          if (label) {
            gsap.to(label, {
              duration: 0.75,
              delay: 0.18,
              ease: "none",
              scrambleText: { text: stages[k].label, chars: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", speed: 0.6 },
              overwrite: true,
            });
          }
          markStage(k);
        });

        /* ---------------- the rail draws itself in as the scene arrives ---------------- */
        const arrive = { trigger: scene, start: "top 62%", once: true };
        const arrival = [
          gsap.from([q("rail-base"), q("rail-future")], {
            scaleX: 0,
            duration: 1.6,
            ease: "glide",
            stagger: 0.35,
            scrollTrigger: arrive,
          }),
          gsap.from([...railBtns, q("rail-arrow"), tRead], {
            opacity: 0,
            y: 6,
            duration: 0.9,
            ease: "glide",
            stagger: 0.09,
            delay: 0.25,
            scrollTrigger: arrive,
          }),
        ];

        /* ---------------- the timeline ---------------- */
        const pinDist = () => Math.round(window.innerHeight * PIN_VH);
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: scene,
            start: "top top",
            end: () => `+=${pinDist()}`,
            pin: true,
            anticipatePin: 1,
            scrub: 0.8,
            onUpdate: (self) => {
              const p = self.progress;
              stageBus.dim = 1 - DIM * Math.min(smooth(p / 0.06), smooth((1 - p) / 0.06));
            },
            onLeave: () => {
              stageBus.dim = 1;
            },
            onLeaveBack: () => {
              stageBus.dim = 1;
            },
          },
        });

        // t₀: power on, type the first session
        tl.to(S, { led: 1, duration: 0.12 }, 0.06)
          .set(S, { line: 1 }, 0.14)
          .to(S, { lineW: 1, duration: 0.16, ease: "power2.out" }, 0.14)
          .set(S, { crtW: 1 }, 0.3)
          .to(S, { crtOn: 1, duration: 0.24, ease: "power3.out" }, 0.3)
          .to(S, { line: 0, duration: 0.14 }, 0.4);
        const typing = crtSchedule(lines, 0.66);
        typing.steps.forEach(({ i, at, d, len }) => tl.to(S, { [`c${i}`]: len, duration: d }, at));
        const typedEnd = typing.end;

        // t₀ → t₁: the CRT powers off, the body stretches, a modern screen boots
        const a0 = typedEnd + 0.34;
        tl.to(S, { crtOn: 0.008, duration: 0.2, ease: "power2.in" }, a0)
          .set(S, { line: 1, lineW: 1 }, a0 + 0.16)
          .to(S, { crtW: 0, lineW: 0, duration: 0.16, ease: "power2.in" }, a0 + 0.18)
          .set(S, { crtOp: 0, line: 0 }, a0 + 0.35)
          .to(S, { led: 0, duration: 0.18 }, a0 + 0.12)
          .to(S, { ...BODY.now, tone: 1, duration: 0.8, ease: "power3.inOut" }, a0 + 0.22)
          .to(S, { t: 1, duration: 1.0, ease: "power1.inOut" }, a0)
          .to(S, { ws: 1, duration: 0.32, ease: "power1.out" }, a0 + 0.86);

        // t₁: write the function, run the test
        const a1 = a0 + 1.2;
        tl.to(S, { code: BFS_LINES.length, duration: 1.55 }, a1)
          .to(S, { test: 1, duration: 0.1 }, a1 + 1.72)
          .to(S, { test: 2, duration: 0.1 }, a1 + 1.98);

        // t₁ → t₂: editor becomes a pane, a browser assembles a site
        const a2 = a1 + 2.5;
        tl.to(S, { edW: R.ed2[2], brL: R.br2[0], duration: 0.9, ease: "power3.inOut" }, a2)
          .to(S, { brOp: 1, duration: 0.3 }, a2 + 0.12)
          .to(S, { t: 2, duration: 0.9, ease: "power1.inOut" }, a2)
          .to(S, { wf: wf.length, duration: 1.3 }, a2 + 0.85);

        // t₂ → t₃: re-tile, chart + terminal from depth, run, tilt
        const a3 = a2 + 2.6;
        tl.to(
          S,
          { edW: R.ed3[2], brL: R.br3[0], brT: R.br3[1], brW: R.br3[2], brH: R.br3[3], duration: 0.85, ease: "power3.inOut" },
          a3,
        )
          .to(S, { chZ: 1, duration: 0.85, ease: "power3.out" }, a3 + 0.35)
          .to(S, { tmZ: 1, duration: 0.85, ease: "power3.out" }, a3 + 0.6)
          .to(S, { t: 3, duration: 1.0, ease: "power1.inOut" }, a3)
          .to(S, { chReveal: 1, duration: 0.6, ease: "power1.inOut" }, a3 + 0.95)
          .to(S, { tmCmd: 1, duration: 0.42 }, a3 + 1.4)
          .set(S, { tmL2: 1 }, a3 + 1.9)
          .to(S, { sim: 1, duration: 1.1, ease: "power1.inOut" }, a3 + 1.98)
          .set(S, { done: 1 }, a3 + 3.12)
          .to(S, { rx: 6, ry: -10, sc: 0.965, duration: 1.1, ease: "power2.inOut" }, a3 + 2.7)
          .to({}, { duration: 0.75 }, a3 + 3.8);

        // after the pin releases, the scene recedes as the next chapter arrives.
        // Absolute positions from the pin itself (a later trigger on a pinned
        // element would otherwise be offset by the pin's own duration). A
        // timeline's trigger is only measured a tick after creation (start =
        // end = 0 until then): while it is unmeasured, park the recession far
        // below, otherwise a context created mid-page (breakpoint round trip,
        // reload with restored scroll) renders the receded end state over the
        // live pin and the scrub never corrects it.
        const pinEnd = () => {
          const st = tl.scrollTrigger;
          return st && st.end > st.start ? st.end : 1e7;
        };
        const recede = gsap.to(q("scene-inner"), {
          yPercent: -6,
          scale: 0.965,
          opacity: 0.12,
          ease: "none",
          scrollTrigger: {
            start: pinEnd,
            end: () => pinEnd() + Math.round(window.innerHeight * 0.8),
            refreshPriority: -1, // always measured after the pin above
            scrub: 0.6,
          },
        });

        const END = tl.duration();
        const stageAt = [0, a0 + 0.42, a2 + 0.45, a3 + 0.45];
        const restAt = [typedEnd + 0.12, a1 + 2.2, a2 + 2.3, END];

        tl.eventCallback("onUpdate", () => {
          // Reverting this context reverts the pin's scrub tween, which
          // re-renders the timeline back toward t₀ with events on. Ignore that
          // pass: it would spawn crossfades and scrambles that outlive the
          // revert and leave the static stage list hidden or garbled.
          if (reverting()) return;
          apply();
          const time = tl.time();
          let k = 0;
          for (let i = 1; i < stageAt.length; i++) if (time >= stageAt[i]) k = i;
          show(k);
        });
        apply();

        // clicking the chart re-runs the simulation: the terminal follows it
        const run = { cmd: 1, started: 1, sim: 0, done: 0 };
        const onResample = safe(() => {
          replaying = true;
          run.sim = 0;
          run.done = 0;
          gsap.to(run, {
            sim: 1,
            duration: REPLAY_S,
            ease: "power1.inOut",
            overwrite: true,
            onUpdate: () => applyTerminal(W, tmE, run),
            onComplete: () => {
              replaying = false;
              apply();
            },
          });
        });
        el.addEventListener(RESAMPLE_EVENT, onResample);

        jumpRef.current = (i: number) => {
          const st = tl.scrollTrigger;
          if (!st) return;
          const y = st.start + (st.end - st.start) * (restAt[i] / END);
          scrollToTarget(Math.round(y) + 1, { duration: 1.6 });
        };

        /* Keyboard focus anywhere in the scene (stage buttons, chart) must land
           on a fully shown control: finish the rail's arrival at once, and if
           focus arrives from below (Shift+Tab out of Ch02), the scene is
           receding and fading after its pin, so bring back its last pinned
           frame. Runs in focusin, before the browser's own focus scroll, which
           then finds the control already in view. Pointer focus (a click,
           not :focus-visible) is left to the click handler. */
        const onFocusIn = (e: FocusEvent) => {
          const t = e.target;
          if (!(t instanceof HTMLElement) || !t.matches(":focus-visible")) return;
          arrival.forEach((tw) => tw.progress(1));
          const st = tl.scrollTrigger;
          if (st && st.end > st.start && st.scroll() > st.end - 1) {
            scrollToTarget(st.end - 1, { immediate: true });
            // the jump updated the triggers synchronously; skip their damped catch-up
            [tl, recede].forEach((a) => a.scrollTrigger?.getTween()?.progress(1));
          }
        };
        scene.addEventListener("focusin", onFocusIn);

        return () => {
          scene.removeEventListener("focusin", onFocusIn);
          chartBtn?.removeAttribute("tabindex");
          el.removeEventListener(RESAMPLE_EVENT, onResample);
          live = null;
          jumpRef.current = () => {};
          stageBus.dim = 1;
          W.reset();
          delete el.dataset.mode;
          delete el.dataset.hint;
          railBtns.forEach((b) => {
            b.dataset.state = "past";
            b.removeAttribute("aria-current");
          });
          // Back to the static list, deterministically. Context revert of the
          // crossfades (staggered, overwrite-killed mid-flight) can leave
          // parts hidden or offset, and ScrambleText never restores its text.
          // These nodes carry no authored inline style, so clear them outright.
          items.forEach((li, i) => {
            const label = li.querySelector<HTMLElement>('[data-evo="stage-label"]');
            if (label) label.textContent = stages[i].label;
          });
          const crossfaded = [...items.flatMap((_, i) => partsOf(i)), odo].filter((n): n is HTMLElement => !!n);
          gsap.killTweensOf(crossfaded);
          gsap.set(crossfaded, { clearProps: "all" });
          const cs = chart.current;
          cs.visible = true;
          cs.reveal = 1;
          cs.sim = 1;
          staticWidth();
        };
      });

      return () => {
        ro.disconnect();
        mm.revert();
      };
    },
    { scope: root },
  );

  const now = BODY.now;
  /** where the last stage sits on the rail (%); the dashed rest is the future */
  const railEnd = ((stages.length - 1) * 100) / stages.length;

  return (
    <div ref={root} className="group/evo relative hidden lg:block">
      <div
        data-evo="scene"
        className="gutter relative flex min-h-[100svh] flex-col justify-center py-28 group-data-[mode=pinned]/evo:h-[100svh] group-data-[mode=pinned]/evo:min-h-0 group-data-[mode=pinned]/evo:pb-14 group-data-[mode=pinned]/evo:pt-20"
      >
        <div data-evo="scene-inner" className="frame origin-[50%_30%]">
          <div className="flex items-stretch gap-[clamp(2rem,4vw,4.5rem)] pr-[clamp(0px,5vw,96px)]">
            {/* ---------- stage text ---------- */}
            <div className="flex w-[clamp(250px,25vw,420px)] flex-none flex-col justify-between gap-10">
              <div
                aria-hidden="true"
                className="relative hidden w-fit select-none font-light leading-none text-fog text-display group-data-[mode=pinned]/evo:block"
              >
                t
                <span className="absolute -bottom-[0.06em] left-[calc(100%+0.04em)] block h-[1em] overflow-hidden text-[0.44em] font-normal leading-none text-violet-hi">
                  <span data-evo="odo" className="block">
                    {stages.map((s) => (
                      <span key={s.key} className="block h-[1em]">
                        {splitMarker(s.marker).sub}
                      </span>
                    ))}
                  </span>
                </span>
              </div>
              <ol className="grid gap-8 [text-shadow:0_0_14px_#050506,0_0_3px_#050506] group-data-[mode=pinned]/evo:gap-0">
                {stages.map((s, i) => (
                  <li key={s.key} data-evo="stage" className="self-end group-data-[mode=pinned]/evo:[grid-area:1/1]">
                    <p data-evo="stage-part" className="mono-label flex items-baseline gap-2 text-mute">
                      <Marker marker={s.marker} className="text-violet-hi" />
                      <span aria-hidden="true">·</span>
                      <span data-evo="stage-label">{s.label}</span>
                    </p>
                    <h3
                      data-evo="stage-part"
                      className="mt-2 text-lead font-medium text-paper text-balance-safe group-data-[mode=pinned]/evo:mt-5 group-data-[mode=pinned]/evo:text-title"
                    >
                      {s.title}
                    </h3>
                    <p
                      data-evo="stage-part"
                      className="mt-1 max-w-[34ch] text-base text-fog group-data-[mode=pinned]/evo:mt-5 group-data-[mode=pinned]/evo:text-lead"
                    >
                      {s.caption}
                    </p>
                    {i === 0 && <SessionTranscript lines={beginning.firstSession} />}
                  </li>
                ))}
              </ol>
            </div>

            {/* ---------- the device ---------- */}
            <figure className="min-w-0 flex-1">
              <div className="w-full max-w-[min(1040px,calc((100svh-300px)*1.6))]">
                <div className="relative" style={{ perspective: "1600px" }}>
                  <div
                    data-evo="device"
                    className="@container relative aspect-[16/10] w-full [--u:calc(100cqw/1000)]"
                    style={{ transformOrigin: "50% 58%" }}
                  >
                    <div
                      data-evo="shell"
                      className="absolute inset-y-0"
                      style={{
                        left: `${now.shL}%`,
                        right: `${now.shR}%`,
                        borderRadius: u(now.shRad),
                        background: C.shellNow,
                        boxShadow: "inset 0 1px 0 rgba(236,235,230,0.075), inset 0 0 0 1px rgba(236,235,230,0.045)",
                      }}
                    >
                      <CrtChin evo="chin" scale={76 / 64} style={{ opacity: 0 }} />
                      <div
                        data-evo="recess"
                        aria-hidden="true"
                        className="absolute"
                        style={{
                          top: u(now.rcT),
                          left: u(now.rcS),
                          right: u(now.rcS),
                          bottom: u(now.rcB),
                          borderRadius: u(now.rcRad),
                          borderStyle: "solid",
                          borderWidth: u(now.rcBw),
                          borderColor: C.recessNow,
                          background: C.recessNow,
                        }}
                      />
                      {/* the glass sits over the recess (inset by recess + bevel + gap) */}
                      <div
                        data-evo="glass"
                        className="absolute overflow-hidden"
                        style={{
                          top: u(GLASS_NOW.t),
                          left: u(GLASS_NOW.s),
                          right: u(GLASS_NOW.s),
                          bottom: u(GLASS_NOW.b),
                          borderRadius: `${u(now.glRx)} / ${u(now.glRy)}`,
                          background: C.void,
                        }}
                      >
                        <CrtLayer lines={beginning.firstSession} style={{ opacity: 0, visibility: "hidden" }} />
                        <span
                          data-evo="crt-line"
                          aria-hidden="true"
                          className="absolute inset-x-0 top-1/2"
                          style={{ height: 2, marginTop: -1, background: C.signal, opacity: 0, transform: "scaleX(0)" }}
                        />
                        <div data-evo="ws" className="absolute" style={{ inset: u(WS_PAD), perspective: "1400px" }}>
                          <EditorPane style={rectStyle(R.ed3)} />
                          <BrowserPane style={rectStyle(R.br3)} />
                          <ChartPane chartRef={chart} style={rectStyle(R.ch3)} />
                          <TerminalPane style={rectStyle(R.tm3)} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <figcaption className="mono-label mt-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-dim">
                  <span>
                    <span className="text-mute">Fig. 1.1</span> · From one terminal to a working system
                  </span>
                  <span className="hidden group-data-[hint=scroll]/evo:inline">
                    Scroll to advance <span className="normal-case">t</span>
                  </span>
                  <span className="group-data-[hint=scroll]/evo:hidden">Click the chart to resample</span>
                </figcaption>
              </div>
            </figure>
          </div>

          {/* ---------- the timeline rail ---------- */}
          <div className="mt-11 hidden pr-[clamp(0px,5vw,96px)] group-data-[mode=pinned]/evo:block">
            <div role="group" aria-label="Evolution timeline" className="relative h-[54px]">
              <span
                data-evo="rail-base"
                aria-hidden="true"
                className="absolute left-0 top-[5px] h-px origin-left bg-line-strong"
                style={{ width: `${railEnd}%` }}
              />
              <span
                data-evo="rail-future"
                aria-hidden="true"
                className="absolute right-3 top-[5px] h-px origin-left"
                style={{
                  left: `${railEnd}%`,
                  backgroundImage: "repeating-linear-gradient(90deg, rgba(236,235,230,0.22) 0 3px, transparent 3px 8px)",
                }}
              />
              <svg data-evo="rail-arrow" aria-hidden="true" viewBox="0 0 8 10" className="absolute right-0 top-0 h-[11px] w-[8px] text-dim">
                <path d="M1.5 1.5 6 5l-4.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.1" />
              </svg>
              <span
                data-evo="rail-fill"
                aria-hidden="true"
                className="absolute left-0 top-[5px] h-px w-full origin-left bg-violet"
                style={{ transform: `scaleX(${railEnd / 100})` }}
              />
              {stages.map((s, i) => (
                <button
                  key={s.key}
                  type="button"
                  data-evo="rail-btn"
                  data-state="past"
                  onClick={() => jumpRef.current(i)}
                  aria-label={`Stage ${i + 1} of ${stages.length}: ${s.label}, ${s.title}`}
                  className="group/m absolute -top-2 -ml-[13.5px] p-2 text-left"
                  style={{ left: `${(i * 100) / stages.length}%` }}
                >
                  <span className="block size-[11px] rounded-full border border-line-strong bg-ink transition-colors duration-500 group-hover/m:border-fog group-data-[state=active]/m:border-violet group-data-[state=active]/m:bg-violet group-data-[state=past]/m:border-violet/80" />
                  <span className="mono-label mt-3 block whitespace-nowrap text-dim transition-colors duration-500 group-hover/m:text-fog group-data-[state=active]/m:text-paper group-data-[state=past]/m:text-mute">
                    <Marker marker={s.marker} className="mr-1.5" />
                    {s.label}
                  </span>
                </button>
              ))}
              <span data-evo="t-read" aria-hidden="true" className="mono-text tnum absolute right-0 top-6 text-mute">
                t = 3.00
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

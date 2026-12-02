"use client";

/**
 * #ch-evolution: the cut between the two projects, as one continuous diagram.
 *
 * Starscale's process is a LINE with an end (Brief → Ship). Lazybull is a
 * LOOP (Learning feeds Strategy). FIG. 3.2 is the first becoming the second:
 * the pipeline's open end lifts, coils back over the line and closes.
 *
 * Desktop (>= 1024px, motion allowed): a full-viewport scene held with CSS
 * `position: sticky` (no GSAP pin) and one scrubbed timeline. It shares its
 * first and last stretch of scroll with its neighbours (negative margins: all
 * three frames are sticky at the top of the same viewport), so nothing is cut:
 *   0  out of Starscale: its copy and its sheet go past the camera; the one
 *      thing that stays is FIG. 3.1's pipeline row, which travels out to the
 *      width of the page and becomes this figure's line.
 *   a  the five steps in a line, an arrow after the last. One packet travels
 *      it once and stops at Ship. "A pipeline ends when it ships."
 *   b  the line bends: the open end coils back, every step takes its new name
 *      as it leaves the line, a sixth node is born where the ring will close.
 *   c  the loop closes (Learning → Strategy, violet), the stage takes one
 *      pulse, the packet that stopped at Ship starts moving again and keeps
 *      moving (a clock, not the scroll). "A system keeps running."
 *   d  a held beat, then the way in to Lazybull: the camera goes through the
 *      loop, and the name is on the other side of it (Lazybull.tsx).
 * Below 1024px: no sticky scene. The figure sits between the two statements
 * and the same line → loop move is scrubbed while it crosses the viewport;
 * nodes carry their index, a key under the figure carries the names.
 * Reduced motion: the closed loop, both statements, nothing scrubbed.
 *
 * The timeline only tweens a plain object (S); one draw() per change solves
 * the geometry (loopGeometry.ts) and writes attributes and transforms. No
 * React state, no layout reads outside refresh.
 *
 * Accessibility: the diagram is decorative (aria-hidden); the figure carries
 * `building.evolution.figure` as visually hidden text, and both statements are
 * real text that is never removed from the accessibility tree.
 */
import { useRef, type CSSProperties } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { building } from "@/content/story";
import { stageBus } from "@/components/about/stage/stageBus";
import Scrim from "./Scrim";
import { TONE } from "./sheets";
import { HANDOFF_VH } from "./handoff";
import {
  STEP,
  boxLayout,
  decode,
  labelShift,
  labelWidth,
  loopX,
  loopY,
  makePose,
  sceneLayout,
  solve,
  type Layout,
} from "./loopGeometry";

const evo = building.evolution;
/** Brief … Ship */
const FROM: readonly string[] = building.starscale.pipeline;
/** Market data … Learning */
const TO: readonly string[] = building.lazybull.system.map((m) => m.label);
const COUNT = TO.length;
const pad = (n: number) => String(n).padStart(2, "0");

/** A statement on two lines, broken where the halves are closest in length. */
function twoLines(text: string): string[] {
  const words = text.split(" ");
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}
const STATEMENTS = [twoLines(evo.before), twoLines(evo.after)];

const PINNED = "(min-width: 1024px) and (prefers-reduced-motion: no-preference)";
const FLOW = "(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)";
const REDUCED = "(prefers-reduced-motion: reduce)";
const WIDE = "(min-width: 1024px)";

/**
 * The pinned scene in vh of scroll (the timeline's unit). The section is
 * PIN + 100 vh tall: its frame is sticky for exactly PIN.
 */
const T = {
  /** the line is in place (the hand-off out of Starscale is over) */
  line: HANDOFF_VH,
  st1: 26,
  run: 50,
  runDur: 28,
  wind: 84,
  windDur: 60,
  born: 140,
  close: 152,
  closed: 166,
  swap: 156,
  /** the loop holds (packets circulating on their own clock) before the way out */
  zoom: 216,
  zoomDur: 34,
} as const;
const PIN = 258;
/**
 * The way out is shared: for the last OUT vh of this scene's hold, Lazybull's
 * frame is already pinned over it (negative margin), so its title arrives
 * through the ring while the ring is still passing the camera.
 */
const OUT = 22;

/** how far the film steps back while the diagram is on */
const DIM = 0.6;
/** how hard the film lunges as the camera goes through the loop (the chapter slates' grammar, quieter) */
const WARP = 0.5;

/**
 * When each step takes its new name, as a share of the bend: in reading order,
 * and late, once the coil has carried every step past the frame's edge (the
 * short names travel; the long ones arrive where there is room for them).
 */
const RENAME: readonly [number, number][] = [
  [0.5, 0.66],
  [0.57, 0.73],
  [0.64, 0.8],
  [0.71, 0.87],
  [0.78, 0.95],
];

/* The packet clock (seconds). One lap: Ship/AI → Learning → Strategy → … */
const LEG = 1;
const REST = 0.16;
/** which node each leg arrives at */
const ARRIVES = [5, 1, 2, 3, 4];
const LAP = ARRIVES.length * (LEG + REST);
const INLET = 1.6;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const span = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);
const inOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/* The server render (and no-JS) state: the closed loop, in a nominal box. */
const NOMINAL = { w: 600, h: 500 };
const STATIC = (() => {
  const L = boxLayout(NOMINAL.w, NOMINAL.h, labelWidth(14), 30, 34);
  return { L, P: solve(L, { carry: 1, wind: 1, born: 1, close: 1, zoom: 0 }, makePose()) };
})();
const GAP = (L: Layout) => L.ns / 2 + 9;
/** the scrim's side padding (0.3em of an 11px label): text edges sit on the grid, plates overhang */
const INSET = 3.3;

const LINE = { fill: "none", strokeWidth: 1, strokeLinecap: "square" as const, strokeLinejoin: "miter" as const };

export default function Evolution() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      const one = <E extends Element = HTMLElement>(sel: string) => section.querySelector<E>(sel);
      const all = <E extends Element = HTMLElement>(sel: string) => Array.from(section.querySelectorAll<E>(sel));

      const canvas = one("[data-evo-canvas]");
      const svg = one<SVGSVGElement>("[data-evo-svg]");
      const inner = one("[data-evo-inner]");
      const linePath = one<SVGPathElement>('[data-evo-path="line"]');
      const railPath = one<SVGPathElement>('[data-evo-path="rail"]');
      const arrowPath = one<SVGPathElement>('[data-evo-path="arrow"]');
      const fbPath = one<SVGPathElement>('[data-evo-path="fb"]');
      const nodes = all<SVGGElement>("[data-evo-node]");
      const lits = all<SVGRectElement>("[data-evo-lit]");
      const pRun = one<SVGCircleElement>('[data-evo-packet="run"]');
      const pLoop = one<SVGCircleElement>('[data-evo-packet="loop"]');
      const pIn = one<SVGCircleElement>('[data-evo-packet="in"]');
      const labels = all("[data-evo-label]");
      const idxEls = all("[data-evo-idx]");
      const nameEls = all("[data-evo-name]");
      const keyRows = all("[data-evo-key]");
      const keyNames = all("[data-evo-keyname]");
      const stepsEl = one("[data-evo-steps]");
      const stateEl = one("[data-evo-state]");
      const iterEl = one("[data-evo-iter]");
      const iterWrap = one("[data-evo-iterwrap]");
      const lineEls = all("[data-evo-line]");
      if (!canvas || !svg || !linePath || !railPath || !arrowPath || !fbPath || nodes.length < COUNT) return;

      /* -------------------------------------------------------- the film */
      /** everything the scroll (or nothing, when static) decides */
      const S = { carry: 1, wind: 1, born: 1, close: 1, zoom: 0, fly: 0, violet: 0, labels: 1, run: 1, alpha: 1, dim: 0 };
      let warp = 0;
      /** the packet clock */
      const clock = { t: 0 };
      const P = makePose();
      let L: Layout = STATIC.L;
      /** stage width: no label may hang past it */
      let stageW = NOMINAL.w;
      let named = true;
      let loopOn = false;
      let iteration = 0;

      /* cached writes: the DOM is only touched when a value changes */
      const last = new Map<Element, Record<string, string>>();
      const put = (el: Element | null, key: string, value: string, attr = true) => {
        if (!el) return;
        let rec = last.get(el);
        if (!rec) last.set(el, (rec = {}));
        if (rec[key] === value) return;
        rec[key] = value;
        if (attr) el.setAttribute(key, value);
        else if (key === "text") el.textContent = value;
        else (el as HTMLElement | SVGElement).style.setProperty(key, value);
      };
      const r2 = (v: number) => String(Math.round(v * 100) / 100);
      const r3 = (v: number) => String(Math.round(v * 1000) / 1000);

      const draw = () => {
        solve(L, S, P);
        put(linePath, "d", P.line);
        put(railPath, "d", P.rail);
        put(railPath, "opacity", r3(P.rail ? S.violet : 0));
        put(arrowPath, "d", P.arrow);
        put(arrowPath, "opacity", r3(1 - smooth(span(S.born, 0.2, 0.8))));
        put(fbPath, "d", P.fb);
        put(canvas, "opacity", r3(S.alpha), false);

        // packets (the clock) or the one that stops at Ship (the scroll)
        const lap = clock.t % LAP;
        const grow = Math.sqrt(P.k);
        for (let i = 0; i < COUNT; i++) {
          const born = i < 5 ? 1 : smooth(span(S.born, 0.35, 1));
          const size = (i < 5 ? 0.8 + 0.2 * S.carry : 1) * born * grow;
          put(nodes[i], "transform", `translate(${r2(P.x[i])} ${r2(P.y[i])}) scale(${r3(size)})`);
          let lit = S.violet;
          if (loopOn) {
            // lit while the packet rests on the node, then a slow decay
            const leg = ARRIVES.indexOf(i);
            if (leg >= 0) {
              const since = (lap - (leg * (LEG + REST) + LEG) + LAP) % LAP;
              lit = Math.max(lit, since < REST ? 1 : Math.max(0, 1 - (since - REST) / 1.2) ** 2);
            }
          } else if (i < 5 && S.run > 0) {
            lit = Math.max(lit, Math.min(1, S.run * 20) * Math.max(0, 1 - Math.abs(S.run * 4 - i) * 2.2));
          }
          put(lits[i], "opacity", r3(lit));
        }

        const running = !loopOn && S.run > 0 && S.run < 1;
        put(pRun, "opacity", r3(running ? Math.min(1, S.run * 20) * (1 - span(S.run, 0.95, 1)) : 0));
        if (running) {
          put(pRun, "cx", r2(P.x[0] + (P.x[4] - P.x[0]) * S.run));
          put(pRun, "cy", r2(P.y[0]));
        }
        if (loopOn) {
          const leg = Math.min(4, Math.floor(lap / (LEG + REST)));
          const a = (3 + leg + inOut(clamp01((lap - leg * (LEG + REST)) / LEG))) * STEP;
          put(pLoop, "cx", r2(loopX(P, a)));
          put(pLoop, "cy", r2(loopY(P, a)));
          put(pLoop, "opacity", "1");
          // market data arrives at Strategy with what was learned
          const arrive = LEG + REST + LEG;
          const u = (lap - (arrive - INLET)) / INLET;
          const on = u > 0 && u < 1;
          put(pIn, "opacity", r3(on ? Math.min(1, u * 8, (1 - u) * 10) : 0));
          if (on) {
            put(pIn, "cx", r2(P.x[0] + (P.x[1] - P.x[0]) * inOut(u)));
            put(pIn, "cy", r2(P.y[0]));
          }
        } else {
          put(pLoop, "opacity", "0");
          put(pIn, "opacity", "0");
        }

        // labels: under a node on the line, outside the ring on the loop
        const gap = GAP(L);
        for (let i = 0; i < COUNT; i++) {
          const p = i < 5 ? span(S.wind, RENAME[i][0], RENAME[i][1]) : span(S.born, 0.3, 1);
          const from = i < 5 ? FROM[i] : "";
          const name = decode(from, TO[i], p);
          // the index ticks over as the name changes (the sixth simply appears)
          put(idxEls[i], "text", i < 5 ? decode(pad(i + 1), pad(i + 1), span(p, 0, 0.4)) : pad(i + 1), false);
          put(nameEls[i], "text", name, false);
          if (keyNames[i]) put(keyNames[i], "text", name, false);
          let x = P.x[i] + P.ux[i] * gap;
          const y = P.y[i] + P.uy[i] * gap;
          if (i > 0 && S.zoom === 0) {
            // a label on its way round the coil never hangs past the frame's edge
            const w = labelWidth(named ? 3 + name.length : 2);
            x -= Math.max(0, x + w * (1 + labelShift(P.ux[i]) / 100) - stageW - 6);
          }
          put(
            labels[i],
            "transform",
            i === 0
              ? // the inlet's label hangs flush with its marker (the frame edge), not centred under it
                `translate3d(${r2(x - L.ns / 2 - INSET)}px,${r2(y)}px,0)`
              : `translate3d(${r2(x)}px,${r2(y)}px,0) translate(${r2(labelShift(P.ux[i]))}%,${r2(labelShift(P.uy[i]))}%)`,
            false,
          );
          const show = i < 5 ? 1 : span(S.born, 0.3, 0.6);
          put(labels[i], "opacity", r3(S.labels * show), false);
          if (keyRows[i]) put(keyRows[i], "opacity", r3(i < 5 ? 1 : 0.25 + 0.75 * show), false);
        }

        // readout: what the drawing is, right now
        put(stepsEl, "text", pad(S.born >= 0.5 ? COUNT : FROM.length), false);
        put(stateEl, "text", decode("open", "closed", span(S.close, 0.7, 1)), false);
        put(iterWrap, "opacity", loopOn ? "1" : "0", false);

        const dim = 1 - DIM * S.dim;
        if (stageBus.dim !== dim) stageBus.dim = dim;
        // the film lunges through the middle of the fly-through and has settled by
        // its end; written only while this scene's own value changes, so the
        // chapter slates (the other writer) are never overruled outside it
        const lunge = S.fly > 0 && S.fly < 1 ? WARP * Math.sin(Math.PI * S.fly) ** 2 : 0;
        if (lunge !== warp) stageBus.warp = warp = lunge;
      };

      const tick = gsap.to(clock, {
        t: LAP,
        duration: LAP,
        ease: "none",
        repeat: -1,
        paused: true,
        onUpdate: draw,
        onRepeat: () => {
          iteration++;
          if (iterEl) iterEl.textContent = `iteration ${pad(iteration)}`;
        },
      });
      const setLoop = (on: boolean) => {
        if (on === loopOn) return;
        loopOn = on;
        if (on) tick.play();
        else tick.pause(0);
        draw();
      };

      /* Starscale's side of the hand-off (FIG. 3.1's pipeline row and what leaves around it) */
      const from = document.getElementById("ch-starscale");
      const fromFrame = from?.querySelector<HTMLElement>("[data-ss-frame]") ?? null;
      const rowNodes = from ? Array.from(from.querySelectorAll<HTMLElement>("[data-pipe-node]")) : [];
      const frame = one("[data-evo-frame]");
      /** layout position inside a positioned ancestor: untouched by transforms and by scroll */
      const within = (el: HTMLElement, ancestor: HTMLElement) => {
        let x = 0;
        let y = 0;
        for (let n: HTMLElement | null = el; n && n !== ancestor; n = n.offsetParent as HTMLElement | null) {
          x += n.offsetLeft;
          y += n.offsetTop;
        }
        return { x, y };
      };
      /** the row's first node, spacing and height, in this scene's own coordinates */
      const rowCarry = () => {
        if (!fromFrame || !frame || rowNodes.length !== FROM.length) return null;
        const a = within(rowNodes[0], fromFrame);
        const b = within(rowNodes[rowNodes.length - 1], fromFrame);
        const me = within(canvas, frame);
        const half = rowNodes[0].offsetWidth / 2;
        const d = (b.x - a.x) / (rowNodes.length - 1);
        if (!(d > 4)) return null;
        return { x0: a.x + half - me.x, d, y: a.y + rowNodes[0].offsetHeight / 2 - me.y };
      };
      let carried = false;

      /** the box the figure is drawn in, in CSS px */
      const measure = (scene: boolean) => {
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (w < 2 || h < 2) return;
        stageW = w;
        svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
        if (scene) {
          const left = frame ? within(canvas, frame).x : 0;
          const carry = rowCarry();
          carried = !!carry;
          // the widest statement line: the ring's longest label stays clear of it
          const text = Math.max(0, ...lineEls.map((el) => el.offsetWidth));
          const names = TO.map((name) => labelWidth(3 + name.length));
          L = sceneLayout(w, h, { far: names[2], near: names[4], text }, window.innerWidth / 2 - left, carry);
        } else {
          L = named ? boxLayout(w, h, labelWidth(14), 30, 34) : boxLayout(w, h, labelWidth(2), 26, 32);
        }
      };

      // labels are placed by transform from here on (the server render uses %)
      labels.forEach((el) => {
        el.style.left = "0";
        el.style.top = "0";
      });

      const mm = gsap.matchMedia();
      mm.add({ pinned: PINNED, flow: FLOW, reduced: REDUCED, wide: WIDE }, (ctx) => {
        const { pinned, flow, wide } = ctx.conditions as Record<string, boolean>;
        named = !!wide;
        last.clear();
        iteration = 0;
        if (iterEl) iterEl.textContent = `iteration ${pad(0)}`;
        const st1 = all('[data-evo-st="0"] [data-evo-line]');
        const st2 = all('[data-evo-st="1"] [data-evo-line]');

        if (pinned) {
          /* ------------------------------------------- the pinned scene */
          const eyebrow = one("[data-evo-eyebrow]");
          const caption = one("[data-evo-caption]");
          const second = one('[data-evo-st="1"]');
          Object.assign(S, { carry: 0, wind: 0, born: 0, close: 0, zoom: 0, fly: 0, violet: 0, labels: 0, run: 0, alpha: 0, dim: 0 });
          measure(true);
          S.violet = carried ? 1 : 0;

          const tl = gsap.timeline({ defaults: { ease: "none" } });
          let aimAll = () => {};

          // 0 · out of Starscale. Both frames are pinned to the same viewport for
          // this stretch: its copy and its sheet come at the camera and pass,
          // and the pipeline row never moves: this figure's line is drawn on top
          // of it at the first instant, then carries it out to the page's width.
          if (carried && from && fromFrame) {
            const q = (sel: string) => Array.from(from.querySelectorAll<HTMLElement>(sel));
            const text = q('[data-ss-out="text"]');
            const sheet = q('[data-ss-out="sheet"]');
            // every layer scales about the middle of the viewport
            const aim = (els: HTMLElement[]) =>
              els.forEach((el) => {
                const o = within(el, fromFrame);
                gsap.set(el, { transformOrigin: `${window.innerWidth / 2 - o.x}px ${window.innerHeight / 2 - o.y}px` });
              });
            aimAll = () => {
              aim(text);
              aim(sheet);
            };
            aimAll();
            tl.set(S, { alpha: 1 }, 0.02)
              .set(q("[data-pipe-node], [data-pipe-track], [data-pipe-fill]"), { autoAlpha: 0 }, 0.02)
              .to(q("[data-pipe-index], [data-pipe-label]"), { autoAlpha: 0, duration: 7, ease: "power1.in" }, 0)
              .to(q('[data-ss-out="rule"], [data-ss-out="caption"]'), { autoAlpha: 0, duration: 9, ease: "power1.in" }, 0)
              .to(q('[data-ss-out="plate"]'), { autoAlpha: 0, duration: 16, ease: "power1.in" }, 0)
              .to(sheet, { scale: 1.55, duration: 30, ease: "power2.in" }, 0)
              .to(sheet, { autoAlpha: 0, duration: 14, ease: "power1.in" }, 14)
              .to(text, { scale: 1.3, duration: 30, ease: "power2.in" }, 2)
              .to(text, { autoAlpha: 0, duration: 14, ease: "power1.in" }, 9)
              .to(S, { violet: 0, duration: 24, ease: "power1.inOut" }, 12);
          } else {
            // no row to take over from: the line unfolds out of its first node
            tl.to(S, { alpha: 1, duration: 6 }, 0);
          }
          // a · the line reaches the page's width, the statement rises, one packet runs it once
          tl.to(S, { dim: 1, duration: 28, ease: "power1.inOut" }, 6)
            .to(S, { carry: 1, duration: T.line, ease: "power3.inOut" }, 0)
            .to(S, { labels: 1, duration: 10 }, T.line - 10)
            .fromTo(eyebrow, { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 12, ease: "power2.out" }, T.st1 - 3)
            .fromTo(st1, { yPercent: 125 }, { yPercent: 0, duration: 18, stagger: 4, ease: "power3.out" }, T.st1)
            .fromTo(caption, { opacity: 0 }, { opacity: 1, duration: 10 }, T.line - 4)
            .to(S, { run: 1, duration: T.runDur, ease: "power1.inOut" }, T.run);
          // b · the line bends; a sixth node is born where the ring will close
          tl.to(S, { wind: 1, duration: T.windDur, ease: "sine.inOut" }, T.wind).to(
            S,
            { born: 1, duration: T.close - T.born, ease: "power2.out" },
            T.born,
          );
          // c · the loop closes; the statement turns over
          tl.to(S, { close: 1, duration: T.closed - T.close, ease: "power2.inOut" }, T.close)
            .to(st1, { yPercent: -125, duration: 11, stagger: 2.5, ease: "power2.in" }, T.swap)
            .fromTo(st2, { yPercent: 125 }, { yPercent: 0, duration: 18, stagger: 4, ease: "power3.out" }, T.swap + 8);
          // d · stillness, then through the loop
          tl.to(S, { zoom: 1, duration: T.zoomDur, ease: "power2.in" }, T.zoom)
            .to(S, { fly: 1, duration: T.zoomDur }, T.zoom)
            .to(S, { labels: 0, duration: 7 }, T.zoom)
            .to(S, { dim: 0, duration: T.zoomDur - 6, ease: "power1.in" }, T.zoom + 4)
            .to(S, { alpha: 0, duration: 10, ease: "power1.in" }, T.zoom + T.zoomDur - 10)
            .to([eyebrow, caption], { opacity: 0, duration: 8 }, T.zoom - 2)
            .to(
              second,
              { scale: 1.32, opacity: 0, filter: "blur(8px)", transformOrigin: "30% 50%", duration: 16, ease: "power2.in" },
              T.zoom - 2,
            );
          tl.set({}, {}, PIN);

          let st: ScrollTrigger | null = null;
          /** one pulse per closing, forward only: re-armed once the scrub is back before it */
          let armed = true;
          const sync = () => {
            const t = tl.time();
            if (t < T.close) armed = true;
            else if (armed && t >= T.closed) {
              armed = false;
              if (st?.isActive) stageBus.pulse(0.4);
            }
            setLoop(!!st?.isActive && t >= T.closed && S.alpha > 0.01);
          };
          tl.eventCallback("onUpdate", () => {
            // keep the scene where the viewport is while the damped scrub catches
            // up outside the sticky range (the frame is already moving by then)
            if (inner && st) {
              const y = st.scroll();
              const off = y < st.start ? y - st.start : y > st.end ? y - st.end : 0;
              put(inner, "transform", off ? `translate3d(0,${Math.round(off)}px,0)` : "none", false);
            }
            sync();
            draw();
          });

          st = ScrollTrigger.create({
            trigger: section,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.8,
            animation: tl,
            onRefresh: () => {
              measure(true);
              aimAll();
              draw();
            },
            onToggle: sync,
          });
          armed = tl.time() < T.closed;
          draw();

          return () => {
            setLoop(false);
            stageBus.dim = 1;
            if (warp) stageBus.warp = warp = 0;
            if (inner) inner.style.transform = "";
          };
        }

        if (flow) {
          /* -------------------------------------------- in the flow of text */
          Object.assign(S, { carry: 1, wind: 0, born: 0, close: 0, zoom: 0, fly: 0, violet: 0, labels: 1, run: 0, alpha: 1, dim: 0 });
          measure(false);
          const CLOSED = 0.94;
          const tl = gsap.timeline({ defaults: { ease: "none" } });
          tl.to(S, { run: 1, duration: 0.2, ease: "power1.inOut" }, 0)
            .to(S, { wind: 1, duration: 0.5, ease: "sine.inOut" }, 0.22)
            .to(S, { born: 1, duration: 0.12, ease: "power2.out" }, 0.7)
            .to(S, { close: 1, duration: 0.12, ease: "power2.inOut" }, 0.82)
            .set({}, {}, 1);

          let visible = false;
          let armed = true;
          const sync = () => {
            const t = tl.time();
            if (t < 0.82) armed = true;
            else if (armed && t >= CLOSED) {
              armed = false;
              if (visible) stageBus.pulse(0.4);
            }
            setLoop(visible && t >= CLOSED);
          };
          tl.eventCallback("onUpdate", () => {
            sync();
            draw();
          });

          // Scrubbed while the whole figure is on screen. The line gets a moment
          // of its own first: it has been in view for a while when the bend
          // starts, and the loop closes before the figure reaches the header.
          const from = () => {
            const vh = window.innerHeight;
            return Math.max(0.2 * vh, Math.min(0.46 * vh, vh - canvas.offsetHeight - 64));
          };
          ScrollTrigger.create({
            trigger: canvas,
            start: () => `top ${Math.round(from())}px`,
            end: () => `+=${Math.round(Math.max(200, from() - 0.1 * window.innerHeight))}`,
            scrub: 0.6,
            animation: tl,
            onRefresh: () => {
              measure(false);
              draw();
            },
          });
          ScrollTrigger.create({
            trigger: canvas,
            start: "top bottom",
            end: "bottom top",
            onToggle: (self) => {
              visible = self.isActive;
              // the film steps back while the figure is on screen
              stageBus.dim = visible ? 1 - DIM : 1;
              sync();
            },
          });
          armed = tl.time() < CLOSED;

          // the statements rise out of their masks, once
          [st1, st2].forEach((lines) => {
            if (!lines.length) return;
            gsap.fromTo(
              lines,
              { yPercent: 125 },
              {
                yPercent: 0,
                duration: 1.2,
                stagger: 0.1,
                ease: "glide",
                scrollTrigger: { trigger: lines[0].parentElement, start: "top 90%", once: true },
              },
            );
          });
          draw();

          return () => {
            setLoop(false);
            stageBus.dim = 1;
          };
        }

        /* ----------------------------------------------- reduced motion */
        Object.assign(S, { carry: 1, wind: 1, born: 1, close: 1, zoom: 0, fly: 0, violet: 0, labels: 1, run: 0, alpha: 1, dim: 0 });
        const still = () => {
          measure(false);
          draw();
        };
        still();
        const ro = new ResizeObserver(still);
        ro.observe(canvas);
        return () => ro.disconnect();
      });
    },
    { scope: root },
  );

  const { L, P } = STATIC;
  const gap = GAP(L);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  /* pinned-scene classes: only with JS (html.js), a fine layout otherwise */
  const sectionStyle = {
    "--evo-h": `${PIN + 100}vh`,
    "--evo-in": `${100 + HANDOFF_VH}vh`,
    "--evo-out": `${100 + OUT}vh`,
  } as CSSProperties;

  return (
    <section
      id="ch-evolution"
      ref={root}
      aria-labelledby="evolution-label"
      style={sectionStyle}
      className="relative overflow-x-clip py-24 md:py-32 lg:motion-safe:[.js_&]:pointer-events-none lg:motion-safe:[.js_&]:-mt-(--evo-in) lg:motion-safe:[.js_&]:-mb-(--evo-out) lg:motion-safe:[.js_&]:h-(--evo-h) lg:motion-safe:[.js_&]:py-0"
    >
      <div
        data-evo-frame=""
        className="lg:motion-safe:[.js_&]:sticky lg:motion-safe:[.js_&]:top-0 lg:motion-safe:[.js_&]:h-screen"
      >
        <div data-evo-inner="" className="gutter lg:motion-safe:[.js_&]:absolute lg:motion-safe:[.js_&]:inset-0">
          <div className="frame grid grid-cols-12 gap-x-4 gap-y-10 md:gap-x-6 lg:items-start lg:motion-safe:[.js_&]:relative lg:motion-safe:[.js_&]:h-full lg:motion-safe:[.js_&]:content-start lg:motion-safe:[.js_&]:gap-y-0 lg:motion-safe:[.js_&]:pt-[25vh]">
            {/* ------------------------------------------------ label */}
            <div
              data-evo-eyebrow=""
              className="col-span-12 -ml-2 flex w-fit items-center gap-4 bg-void/70 px-2 py-1 text-mute lg:col-span-6"
            >
              <span className="mono-label tnum whitespace-nowrap text-paper">03.1 → 03.2</span>
              <span aria-hidden="true" className="h-px w-10 shrink-0 bg-line-strong md:w-16" />
              <p id="evolution-label" className="mono-label">
                {evo.label}
              </p>
            </div>

            {/* ------------------------------------------- before */}
            <p
              data-evo-st="0"
              className="col-span-12 text-display font-medium text-mute lg:col-span-6 lg:col-start-1 lg:row-start-2 lg:motion-safe:[.js_&]:col-span-7 lg:motion-safe:[.js_&]:col-start-1 lg:motion-safe:[.js_&]:mt-7 lg:motion-safe:[.js_&]:text-paper"
            >
              {STATEMENTS[0].map((line, i) => (
                <span key={i} className="-mb-[0.2em] block overflow-clip pb-[0.2em]">
                  <span data-evo-line="" className="inline-block will-change-transform">
                    {line}
                  </span>
                </span>
              ))}
            </p>

            {/* ------------------------------------------- figure */}
            <figure className="col-span-12 md:col-span-10 lg:col-span-6 lg:col-start-7 lg:row-span-3 lg:row-start-1 lg:motion-safe:[.js_&]:static lg:motion-safe:[.js_&]:col-span-12 lg:motion-safe:[.js_&]:col-start-1 lg:motion-safe:[.js_&]:row-span-1 lg:motion-safe:[.js_&]:row-start-3">
              <div
                aria-hidden="true"
                className="relative aspect-[6/5] w-full max-w-[40rem] motion-reduce:bg-void/80 lg:max-w-none lg:motion-safe:[.js_&]:static lg:motion-safe:[.js_&]:aspect-auto [html:not(.js)_&]:bg-void/80"
              >
                <div data-evo-canvas="" className="absolute inset-0">
                  <svg
                    data-evo-svg=""
                    viewBox={`0 0 ${NOMINAL.w} ${NOMINAL.h}`}
                    className="absolute inset-0 h-full w-full"
                    overflow="visible"
                    fill="none"
                  >
                    <path data-evo-path="line" d={P.line} stroke={TONE.paper} strokeOpacity={0.62} {...LINE} />
                    <path data-evo-path="rail" d="" stroke={TONE.violet} opacity={0} {...LINE} />
                    <path data-evo-path="arrow" d="" stroke={TONE.paper} strokeOpacity={0.62} opacity={0} {...LINE} />
                    <path data-evo-path="fb" d={P.fb} stroke={TONE.violet} {...LINE} />
                    {TO.map((label, i) => (
                      <g key={label} data-evo-node={i} transform={`translate(${P.x[i]} ${P.y[i]})`}>
                        <rect
                          x={-L.ns / 2}
                          y={-L.ns / 2}
                          width={L.ns}
                          height={L.ns}
                          fill={TONE.void}
                          stroke={TONE.paper}
                          strokeOpacity={0.8}
                          strokeWidth={1}
                          vectorEffect="non-scaling-stroke"
                        />
                        <rect
                          data-evo-lit=""
                          x={-L.ns / 2}
                          y={-L.ns / 2}
                          width={L.ns}
                          height={L.ns}
                          fill={TONE.violet}
                          stroke={TONE.violet}
                          strokeWidth={1}
                          vectorEffect="non-scaling-stroke"
                          opacity={0}
                        />
                      </g>
                    ))}
                    <circle data-evo-packet="in" r={3} cx={0} cy={0} fill={TONE.paper} opacity={0} />
                    <circle data-evo-packet="run" r={3.5} cx={0} cy={0} fill={TONE.violet} opacity={0} />
                    <circle data-evo-packet="loop" r={3.5} cx={0} cy={0} fill={TONE.violet} opacity={0} />
                  </svg>
                  {TO.map((label, i) => (
                    <span
                      key={label}
                      data-evo-label=""
                      className="mono-label absolute whitespace-nowrap text-paper will-change-transform"
                      style={{
                        left: pct(P.x[i] + P.ux[i] * gap - (i === 0 ? L.ns / 2 + INSET : 0), NOMINAL.w),
                        top: pct(P.y[i] + P.uy[i] * gap, NOMINAL.h),
                        transform: i === 0 ? undefined : `translate(${labelShift(P.ux[i])}%, ${labelShift(P.uy[i])}%)`,
                      }}
                    >
                      <Scrim tone="firm">
                        <span data-evo-idx="" className="tnum text-mute">
                          {pad(i + 1)}
                        </span>
                        <span className="hidden lg:inline">
                          {" "}
                          <span data-evo-name="">{label}</span>
                        </span>
                      </Scrim>
                    </span>
                  ))}
                </div>
              </div>

              {/* below 1024px the nodes carry an index; this is their key */}
              <ol aria-hidden="true" className="mt-8 grid max-w-[40rem] grid-cols-2 gap-x-6 gap-y-2.5 lg:hidden">
                {TO.map((label, i) => (
                  <li key={label} data-evo-key="" className="mono-label -ml-[0.3em] text-paper">
                    <Scrim tone="firm">
                      <span className="tnum mr-3 text-mute">{pad(i + 1)}</span>
                      <span data-evo-keyname="">{label}</span>
                    </Scrim>
                  </li>
                ))}
              </ol>

              <figcaption
                data-evo-caption=""
                className="mono-label mt-8 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 leading-[1.9] text-mute lg:motion-safe:[.js_&]:absolute lg:motion-safe:[.js_&]:inset-x-0 lg:motion-safe:[.js_&]:bottom-[9.5vh] lg:motion-safe:[.js_&]:mt-0"
              >
                <span className="sr-only">Fig. 3.2. {evo.figure}</span>
                <span aria-hidden="true" className="-ml-[0.3em]">
                  <Scrim tone="firm">
                    <span className="text-paper">Fig. 3.2</span> · {evo.figure}
                  </Scrim>
                </span>
                {/* the live counter trails the readout where the row starts at the
                    left, and leads it where the row is set flush right (pinned) */}
                <span
                  aria-hidden="true"
                  className="tnum -ml-[0.3em] flex items-baseline gap-x-4 lg:motion-safe:[.js_&]:-mr-[0.3em] lg:motion-safe:[.js_&]:ml-0 lg:motion-safe:[.js_&]:flex-row-reverse"
                >
                  <span>
                    <Scrim tone="firm">
                      steps{" "}
                      <span data-evo-steps="" className="text-paper">
                        {pad(COUNT)}
                      </span>{" "}
                      · <span data-evo-state="">closed</span>
                    </Scrim>
                  </span>
                  <span data-evo-iterwrap="" className="text-violet-hi motion-reduce:hidden" style={{ opacity: 0 }}>
                    <Scrim tone="firm">
                      <span data-evo-iter="">iteration 00</span>
                    </Scrim>
                  </span>
                </span>
              </figcaption>
            </figure>

            {/* -------------------------------------------- after */}
            <p
              data-evo-st="1"
              className="col-span-12 text-display font-medium text-paper lg:col-span-6 lg:col-start-1 lg:row-start-3 lg:motion-safe:[.js_&]:col-span-7 lg:motion-safe:[.js_&]:col-start-1 lg:motion-safe:[.js_&]:row-start-2 lg:motion-safe:[.js_&]:mt-7"
            >
              {STATEMENTS[1].map((line, i) => (
                <span key={i} className="-mb-[0.2em] block overflow-clip pb-[0.2em]">
                  <span data-evo-line="" className="inline-block will-change-transform">
                    {line}
                  </span>
                </span>
              ))}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

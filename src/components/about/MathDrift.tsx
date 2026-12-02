"use client";

/**
 * <MathDrift> — floating mathematics behind the /about chapters
 * (fixed, z-10, aria-hidden, pointer-events none).
 *
 * KaTeX fragments (server-rendered, via <Equation>) at three depths:
 *   far   14px  10%      mid  20px  16%      near  30px  24%, slightly blurred
 * Each depth moves at its own rate with the page scroll (wrapping around the
 * viewport, so the field never runs out), drifts upward very slowly, and
 * shifts against the pointer (lerped, depth-scaled): a parallax field you fly
 * through.
 *
 * Every chapter shows its own subset and the sets crossfade at chapter
 * boundaries (fragments shared by two sets simply stay):
 *   opening / ch1  general     ch2  mathematics & physics     ch3  quant
 *   ch4  none (stillness)      ch5  none (the ending: a held line, credits,
 *                                    the last frame; nothing drifts across it)
 * The field never competes with what you read: near/mid fragments travel in
 * the right half, dense chapters dim the whole field, and any fragment that
 * slides behind a chapter's text or figure ducks to ~12% until it is clear
 * (visible blocks tracked by an IntersectionObserver, overlap tested ~10x/s).
 *
 * The fixed chrome owns its bands, at every size: the header band (top 64px,
 * which also holds the compact HUD's progress bar), the HUD's bottom readouts
 * (process line, coordinates, chapter tag) and the chapter rail. Fragments
 * fade to nothing before they reach the top or bottom band and are kept
 * clear of the rail and the page gutters (bands measured from the HUD itself
 * on resize / refresh, never per frame).
 *
 * Desktop: full. Phone: 4 fragments, scroll parallax only.
 * Reduced motion: a few static fragments (instant set changes), placed
 * inside the clear area.
 * Renders after mount only (positions depend on the viewport and mode).
 */
import { useEffect, useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { Equation } from "@/components/ui/Equation";
import type { EquationKey } from "@/content/equations";
import { useIsPhone, useMounted, usePrefersReducedMotion } from "@/lib/hooks";
import { SECTION } from "./hud/sections";
import { subscribeChapters } from "./hud/tracker";
import { whenPageRevealed } from "./hud/pageReveal";

type Layer = 0 | 1 | 2;
type Mode = "desktop" | "phone" | "still" | "still-phone";
/** x / y: starting position in % of the viewport; chapters: HUD_SECTIONS indices */
type Fragment = { name: EquationKey; x: number; y: number; layer: Layer; chapters: readonly number[] };

const LAYERS = [
  { size: 14, opacity: 0.1, scroll: 0.05, drift: 1.4, depth: 10, blur: "none" },
  { size: 20, opacity: 0.16, scroll: 0.11, drift: 2.8, depth: 20, blur: "none" },
  { size: 30, opacity: 0.24, scroll: 0.2, drift: 4.6, depth: 38, blur: "blur(0.7px)" },
] as const;

/** The SiteHeader's band (fixed, h-16); the compact HUD's progress bar lives inside it. */
const HEADER_BAND = 64;
/** A fragment has faded out completely by the time its edge reaches a band (px of travel). */
const RAMP = 40;
/** Clearance kept around the HUD's own boxes (px). */
const CLEAR = 10;

const { opening, beginning, thinking, building } = SECTION;
const GENERAL = [opening, beginning];
/** phones / reduced motion: the same few fragments wherever the field shows at all */
const WHERE_SHOWN = [opening, beginning, thinking, building];

/**
 * Field strength per chapter (multiplies every layer). Chapters 02 and 03 are
 * dense (plates, figures, body copy), so the field recedes there. Chapter 02
 * recedes furthest: its plates carry five typeset equations of their own and
 * the film behind draws the mathematics. Chapter 04 is stillness.
 */
const INTENSITY = [1, 1, 0.45, 0.7, 0, 0] as const;

/* Lanes: the chapters' text lives in the left ~45% of the screen, so near and
   mid fragments only travel through the right half; the text column only ever
   gets the faint far layer. x/y are tuned for the opening frame: the field
   opens up around the statement (top band, right side, under the tag), just
   inside the clear area between the header band and the HUD's bottom band.
   x is a preferred position: at run time it is nudged so the whole fragment
   (and its pointer sway) stays inside the gutters and clear of the rail. */
const DESKTOP: readonly Fragment[] = [
  // general (opening + chapter 01)
  { name: "euler", x: 63, y: 13, layer: 2, chapters: [...GENERAL, thinking] },
  { name: "matrix", x: 76, y: 74, layer: 2, chapters: [...GENERAL, thinking] },
  { name: "gradient", x: 47, y: 22, layer: 1, chapters: [...GENERAL, thinking] },
  { name: "lorenz", x: 66, y: 40, layer: 1, chapters: [...GENERAL, thinking] },
  { name: "integral", x: 81, y: 85, layer: 1, chapters: [...GENERAL, thinking] },
  { name: "newton", x: 88, y: 22, layer: 0, chapters: [...GENERAL, thinking] },
  { name: "sorting", x: 26, y: 12, layer: 0, chapters: GENERAL },
  { name: "bfs", x: 18, y: 25, layer: 0, chapters: GENERAL },
  { name: "bfsFrontier", x: 78, y: 31, layer: 0, chapters: GENERAL },
  { name: "entropy", x: 30, y: 80, layer: 0, chapters: [...GENERAL, building] },
  // mathematics & physics (chapter 02)
  { name: "schrodinger", x: 57, y: 57, layer: 2, chapters: [thinking] },
  { name: "maxwell", x: 49, y: 66, layer: 1, chapters: [thinking] },
  { name: "gravity", x: 9, y: 50, layer: 0, chapters: [thinking] },
  { name: "normal", x: 90, y: 63, layer: 0, chapters: [thinking, building] },
  // quant (chapter 03)
  { name: "gbm", x: 59, y: 36, layer: 2, chapters: [building] },
  { name: "bayes", x: 70, y: 86, layer: 2, chapters: [building] },
  { name: "gbmSolution", x: 48, y: 70, layer: 1, chapters: [building] },
  { name: "expectation", x: 80, y: 10, layer: 1, chapters: [building] },
  { name: "binomial", x: 6, y: 77, layer: 0, chapters: [building] },
];

/* Phones: four fragments, two depths, scroll parallax only. The statement
   sits low on a phone, so the field opens in the band above it (below the
   header band). */
const PHONE: readonly Fragment[] = [
  { name: "euler", x: 52, y: 13, layer: 1, chapters: WHERE_SHOWN },
  { name: "sorting", x: 8, y: 21, layer: 0, chapters: WHERE_SHOWN },
  { name: "gradient", x: 72, y: 28, layer: 0, chapters: WHERE_SHOWN },
  { name: "gbm", x: 13, y: 36, layer: 1, chapters: WHERE_SHOWN },
];

/* Reduced motion (desktop / tablet): a few static fragments. */
const STILL: readonly Fragment[] = [
  { name: "euler", x: 66, y: 13, layer: 1, chapters: WHERE_SHOWN },
  { name: "gradient", x: 10, y: 20, layer: 0, chapters: WHERE_SHOWN },
  { name: "sorting", x: 82, y: 31, layer: 0, chapters: WHERE_SHOWN },
  { name: "gbm", x: 62, y: 70, layer: 1, chapters: WHERE_SHOWN },
  { name: "entropy", x: 22, y: 86, layer: 0, chapters: WHERE_SHOWN },
];

const FRAGMENTS: Record<Mode, readonly Fragment[]> = {
  desktop: DESKTOP,
  phone: PHONE,
  still: STILL,
  "still-phone": PHONE,
};

export default function MathDrift() {
  const mounted = useMounted();
  const phone = useIsPhone();
  const reduce = usePrefersReducedMotion();
  if (!mounted) return null;
  const mode: Mode = reduce ? (phone ? "still-phone" : "still") : phone ? "phone" : "desktop";
  return <DriftField key={mode} mode={mode} />;
}

function DriftField({ mode }: { mode: Mode }) {
  const root = useRef<HTMLDivElement>(null);
  const onActive = useRef<(index: number) => void>(() => {});
  const fragments = FRAGMENTS[mode];

  useGSAP(
    (_ctx, contextSafe) => {
      const el = root.current;
      if (!el || !contextSafe) return;
      // three levels per fragment: the node moves (transform) and carries the
      // band fade (opacity, composited), the set level fades with the chapter
      // sets (autoAlpha), the face ducks behind text (opacity)
      const nodes = gsap.utils.toArray<HTMLElement>("[data-frag]", el);
      const sets = nodes.map((n) => n.querySelector<HTMLElement>("[data-set]") ?? n);
      const faces = nodes.map((n) => n.querySelector<HTMLElement>("[data-face]") ?? n);
      const animated = mode === "desktop" || mode === "phone";
      const drifting = mode === "desktop";
      const pointerOn = mode === "desktop" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

      const setX = nodes.map((n) => gsap.quickSetter(n, "x", "px"));
      const setY = nodes.map((n) => gsap.quickSetter(n, "y", "px"));
      const shown = nodes.map(() => false);
      const ducked = nodes.map(() => false);
      // current screen rect of every fragment (kept by layout(), read by the duck test)
      const posX = new Float32Array(nodes.length);
      const posY = new Float32Array(nodes.length);
      const sizeW = new Float32Array(nodes.length);
      const sizeH = new Float32Array(nodes.length);
      // horizontal correction that keeps each fragment inside the clear area
      const shiftX = new Float32Array(nodes.length);
      // last band opacity written per fragment (-1: never written)
      const bandAlpha = new Float32Array(nodes.length).fill(-1);

      let vw = window.innerWidth;
      let vh = window.innerHeight;
      /** live viewport height (phones: follows the URL bar; vh only follows real resizes) */
      let liveH = vh;
      let t = 0;
      let frame = 0;
      let tx = 0;
      let ty = 0;
      let px = 0;
      let py = 0;
      let active = -1;
      let revealed = false;
      let running = false;
      let stopCall: gsap.core.Tween | null = null;

      /* ---- the clear area: everything but the fixed chrome's bands ----
         top     the header band (fixed height)
         bottom  the HUD's bottom readouts (desktop: process line + coordinates,
                 below 1024: the chapter tag), measured as an inset from the
                 bottom edge so it follows the phone URL bar
         sides   the page gutters, and the chapter rail where it is shown */
      let clearLeft = 16;
      let clearRight = vw - 16;
      let bottomInset = 56;
      const clearTop = HEADER_BAND;
      const clearBottom = () => liveH - bottomInset;

      const measureZones = () => {
        const gutter = Math.min(48, Math.max(16, vw * 0.034)); // = the `gutter` utility
        clearLeft = gutter;
        clearRight = vw - gutter;
        let inset = CLEAR;
        const hud = document.querySelector<HTMLElement>("[data-about-hud]");
        hud?.querySelectorAll<HTMLElement>("[data-hud-zone]").forEach((zone) => {
          const r = zone.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return; // not displayed at this size
          if (zone.dataset.hudZone === "bottom") inset = Math.max(inset, liveH - r.top + CLEAR);
          else if (zone.dataset.hudZone === "right") clearRight = Math.min(clearRight, r.left - CLEAR);
        });
        bottomInset = inset;
        for (let i = 0; i < nodes.length; i++) {
          const f = fragments[i];
          const sway = pointerOn ? LAYERS[f.layer].depth : 0;
          const left = (f.x / 100) * vw;
          const min = clearLeft + sway;
          const max = clearRight - sizeW[i] - sway;
          shiftX[i] = (max < min ? min : Math.min(max, Math.max(min, left))) - left;
        }
      };

      const measure = () => {
        nodes.forEach((n, i) => {
          sizeW[i] = n.offsetWidth;
          sizeH[i] = n.offsetHeight;
        });
        measureZones();
      };

      // 0 inside a band, easing up to 1 over RAMP px of clear space
      const bandFade = (top: number, height: number) => {
        const a = Math.min(top - clearTop, clearBottom() - (top + height)) / RAMP;
        return a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a);
      };

      const layout = (scroll: number) => {
        const margin = vh * 0.12 + 48;
        const period = vh + margin * 2;
        const floor = clearTop + RAMP;
        const ceiling = clearBottom() - RAMP;
        for (let i = 0; i < nodes.length; i++) {
          const f = fragments[i];
          const L = LAYERS[f.layer];
          let x = shiftX[i];
          let y = (f.y / 100) * vh;
          if (animated) {
            y -= scroll * L.scroll + t * (drifting ? L.drift : 0);
            y = ((((y + margin) % period) + period) % period) - margin;
            y -= py * L.depth;
            x -= px * L.depth;
          } else {
            // static fragments sit fully inside the clear area
            y = Math.max(floor, Math.min(y, ceiling - sizeH[i]));
          }
          setX[i](x);
          setY[i](y);
          posX[i] = (f.x / 100) * vw + x;
          posY[i] = y;
          // band fade: written only when it changes (most frames write nothing)
          const alpha = bandFade(y, sizeH[i]);
          const last = bandAlpha[i];
          if (alpha !== last && (Math.abs(alpha - last) > 0.01 || alpha === 0 || alpha === 1)) {
            bandAlpha[i] = alpha;
            nodes[i].style.opacity = String(Math.round(alpha * 1000) / 1000);
          }
        }
      };

      /* ---- ducking: a fragment recedes while it passes behind the chapters'
         text or figures, so the field never competes with what you read ---- */
      const PROTECT = "p, h2, h3, li, blockquote, figcaption, figure, canvas, svg";
      const PAD = 12;
      const blocks = new Set<Element>();
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) blocks.add(e.target);
            else blocks.delete(e.target);
          }
        },
        { rootMargin: "8% 0px" },
      );
      // block → the elements whose inline opacity (written by GSAP: the
      // opening's intro and scrub) decides whether it can be seen at all; a
      // faded block protects nothing. Inline styles are cheap to read.
      // (The HUD needs no ducking: its readouts and rail sit in the bands the
      // field never enters.)
      const gatesOf = new Map<Element, HTMLElement[]>();
      const faded = (g: HTMLElement) => g.style.opacity !== "" && parseFloat(g.style.opacity) < 0.15;
      const scan = () => {
        io.disconnect();
        blocks.clear();
        gatesOf.clear();
        const main = document.getElementById("main");
        const opening = document.getElementById("opening");
        if (!main) return;
        main.querySelectorAll(PROTECT).forEach((node) => {
          if (opening?.contains(node)) return; // the opening is composed with the field...
          io.observe(node);
        });
        // ...but never shows through the statement's actual words (per-word
        // boxes), the tag or the hint; each is gated by its own ancestors (the
        // intro and the scrub fade words, lines, the tag row and the hint)
        if (opening) {
          opening.querySelectorAll<HTMLElement>("[data-word], p, button").forEach((node) => {
            const chain: HTMLElement[] = [];
            for (let n: HTMLElement | null = node; n && n !== opening; n = n.parentElement) chain.push(n);
            gatesOf.set(node, chain);
            io.observe(node);
          });
        }
      };
      const duck = contextSafe(() => {
        if (!blocks.size && !ducked.some(Boolean)) return;
        const rects: DOMRect[] = [];
        blocks.forEach((b) => {
          if (gatesOf.get(b)?.some(faded)) return;
          const r = b.getBoundingClientRect();
          if (r.width > 1 && r.height > 1) rects.push(r);
        });
        for (let i = 0; i < nodes.length; i++) {
          let hit = false;
          if (shown[i]) {
            const x0 = posX[i];
            const y0 = posY[i];
            const x1 = x0 + sizeW[i];
            const y1 = y0 + sizeH[i];
            for (const r of rects) {
              if (x1 > r.left - PAD && x0 < r.right + PAD && y1 > r.top - PAD && y0 < r.bottom + PAD) {
                hit = true;
                break;
              }
            }
          }
          if (hit === ducked[i]) continue;
          ducked[i] = hit;
          gsap.to(faces[i], {
            opacity: hit ? 0.12 : 1,
            duration: hit ? 0.45 : 1.0,
            ease: "power2.out",
            overwrite: true,
          });
        }
      });

      const tick = (_time: number, deltaMs: number) => {
        const dt = Math.min(deltaMs / 1000, 1 / 20);
        t += dt;
        if (pointerOn) {
          const k = 1 - Math.exp(-dt * 2.4);
          px += (tx - px) * k;
          py += (ty - py) * k;
        }
        layout(window.scrollY);
      };
      // The duck test READS layout, so it runs at the very front of the frame
      // (prioritized), before Lenis / ScrollTrigger / anyone writes: the rects
      // come from the clean, last-rendered layout and never force a reflow.
      const read = () => {
        if (++frame % 6 === 0) duck();
      };

      const startLoop = () => {
        if (running || !animated) return;
        running = true;
        gsap.ticker.add(read, false, true);
        gsap.ticker.add(tick);
      };
      const stopLoop = () => {
        if (!running) return;
        running = false;
        gsap.ticker.remove(read);
        gsap.ticker.remove(tick);
      };

      const apply = (index: number, instant: boolean) => {
        // the whole field recedes in dense chapters (0 = stillness: the sets handle it)
        const intensity = INTENSITY[index] ?? 1;
        if (intensity > 0) {
          if (instant) gsap.set(el, { opacity: intensity });
          else gsap.to(el, { opacity: intensity, duration: 1.4, ease: "power2.inOut", overwrite: "auto" });
        }
        sets.forEach((n, k) => {
          const f = fragments[k];
          const on = f.chapters.includes(index);
          if (on === shown[k]) return;
          shown[k] = on;
          const opacity = on ? LAYERS[f.layer].opacity : 0;
          if (instant) {
            gsap.set(n, { autoAlpha: opacity });
          } else if (on) {
            gsap.to(n, {
              autoAlpha: opacity,
              duration: 1.8,
              delay: 0.15 + f.layer * 0.18 + (k % 4) * 0.07,
              ease: "glide",
              overwrite: "auto",
            });
          } else {
            gsap.to(n, { autoAlpha: 0, duration: 0.9, ease: "power2.out", overwrite: "auto" });
          }
        });
        duck();
        // keep the loop alive only while something can be seen
        stopCall?.kill();
        stopCall = null;
        if (shown.some(Boolean)) startLoop();
        else stopCall = gsap.delayedCall(1.1, stopLoop);
      };

      onActive.current = contextSafe((index: number) => {
        active = index;
        if (revealed) apply(index, !animated);
      });

      // first placement (still hidden), then reveal after the opening statement
      measure();
      layout(window.scrollY);
      scan();
      const reveal = contextSafe((afterTransition: boolean) => {
        const go = () => {
          revealed = true;
          if (active >= 0) apply(active, !animated);
        };
        if (!animated) return go();
        const deep = window.scrollY > window.innerHeight * 0.5;
        gsap.delayedCall(deep ? 0.2 : afterTransition ? 1.8 : 2.8, go);
      });
      const cancelReveal = whenPageRevealed(reveal);

      // KaTeX fonts change the fragments' boxes once they land
      let alive = true;
      document.fonts?.ready.then(() => {
        if (!alive) return;
        measure();
        layout(window.scrollY);
      });
      // layout changes (pins, late content, breakpoints) → re-collect the
      // protected blocks and re-measure the chrome's bands
      const onRefresh = () => {
        scan();
        measure();
        layout(window.scrollY);
      };
      ScrollTrigger.addEventListener("refresh", onRefresh);

      const onMove = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        tx = (e.clientX / window.innerWidth) * 2 - 1;
        ty = (e.clientY / window.innerHeight) * 2 - 1;
      };
      // phones: the URL bar changes innerHeight while scrolling; only re-measure
      // on real resizes (width change or a large height change). The bottom
      // band follows the live height either way (it is an inset from the edge).
      const onResize = () => {
        const w = window.innerWidth;
        liveH = window.innerHeight;
        if (w === vw && Math.abs(liveH - vh) < vh * 0.2) {
          if (!running) layout(window.scrollY);
          return;
        }
        vw = w;
        vh = liveH;
        measure();
        layout(window.scrollY);
      };
      // without a running loop (reduced motion) the duck test follows the scroll
      let lastDuck = 0;
      const onScroll = () => {
        const now = performance.now();
        if (now - lastDuck < 140) return;
        lastDuck = now;
        duck();
      };
      if (pointerOn) window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("resize", onResize, { passive: true });
      if (!animated) window.addEventListener("scroll", onScroll, { passive: true });

      return () => {
        alive = false;
        cancelReveal();
        stopLoop();
        io.disconnect();
        ScrollTrigger.removeEventListener("refresh", onRefresh);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("resize", onResize);
        window.removeEventListener("scroll", onScroll);
        onActive.current = () => {};
      };
    },
    { scope: root },
  );

  // the shared chapter trigger must not be created inside a gsap context
  useEffect(() => subscribeChapters({ onActive: (index) => onActive.current(index) }), []);

  const animated = mode === "desktop" || mode === "phone";
  return (
    <div ref={root} aria-hidden="true" data-math-drift="" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {fragments.map((f, i) => {
        const L = LAYERS[f.layer];
        return (
          <div
            key={`${f.name}-${i}`}
            data-frag=""
            className={`absolute top-0 whitespace-nowrap text-paper ${animated ? "will-change-transform" : ""}`}
            style={{ left: `${f.x}%`, fontSize: `${L.size}px`, filter: L.blur }}
          >
            <div data-set="" style={{ opacity: 0, visibility: "hidden" }}>
              <div data-face="">
                <Equation name={f.name} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

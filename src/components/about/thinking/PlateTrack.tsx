"use client";

/**
 * The Chapter 02 track: five plates, one DOM, three behaviours.
 *
 * ≥1024px, motion allowed — A TRACKING SHOT THROUGH FIVE PLATES
 *   A tall wrapper (100svh + the journey as vertical scroll, sized in CSS so
 *   it is right from the first paint) holds a `position: sticky` 100svh frame.
 *   No pin: the frame never switches to `fixed`, so the browser records no
 *   layout shift where the track engages or releases.
 *   Scroll progress through the wrapper is mapped through `dwell()` (the track
 *   rests on each plate and travels decisively in between) and followed with
 *   a damped tween. That one number, the track's position in plates, drives
 *   everything, from one writer:
 *     · the track's translation;
 *     · every plate's place in space. The frame is a lens (perspective); a
 *       plate hinges on the edge it shares with its neighbour: arriving, it
 *       is turned away from us and further back and swings flat as it
 *       reaches the middle; leaving, it turns the other way and falls back.
 *       Its layers (figure, caption, label, statement, body, equation, hint)
 *       stand off its plane while it travels and lose light with distance,
 *       so they parallax against each other and re-assemble into one flat
 *       sheet at rest. At rest nothing carries a transform: type and canvases
 *       are pixel-true and pointer maths inside the figures is exact;
 *     · the film behind (stageBus.plate): its surface takes the mathematics
 *       of the plate in front of it;
 *     · which plate is active, and each plate's entrance.
 *   Keyboard focus inside a plate glides that plate into view at once; a
 *   reader who stops mid-travel is carried on to the plate they were
 *   heading for (any wheel, touch, key, pointer or scrollbar input takes over).
 *
 * <1024px, motion allowed — SWIPE CAROUSEL
 *   CSS scroll-snap (88vw slides), dots + N / 5 + prev/next, active slide via
 *   IntersectionObserver; the film follows the swipe.
 *
 * prefers-reduced-motion — STACK
 *   No sticky frame, no transforms; plates stack vertically, every figure is
 *   a still frame. Layout switches by CSS (html.reduced), so nothing flashes.
 */
import { useCallback, useRef, useState, type ComponentType, type CSSProperties, type RefObject } from "react";
import { gsap, ScrollTrigger, SplitText, useGSAP } from "@/lib/gsap";
import { usePrefersReducedMotion } from "@/lib/hooks";
import { getLenis, scrollToTarget } from "@/components/system/SmoothScroll";
import { openMasks } from "@/components/ui/SplitReveal";
import { stageBus } from "@/components/about/stage/stageBus";
import { thinking, type PlateKey } from "@/content/story";
import type { PlateProps } from "./types";
import PlateSlide from "./PlateSlide";
import AlgorithmsPlate from "./plates/AlgorithmsPlate";
import MathematicsPlate from "./plates/MathematicsPlate";
import PhysicsPlate from "./plates/PhysicsPlate";
import MachineLearningPlate from "./plates/MachineLearningPlate";
import QuantPlate from "./plates/QuantPlate";

const VIZ: Record<PlateKey, ComponentType<PlateProps>> = {
  algorithms: AlgorithmsPlate,
  mathematics: MathematicsPlate,
  physics: PhysicsPlate,
  learning: MachineLearningPlate,
  quant: QuantPlate,
};

const PLATES = thinking.plates;
const N = PLATES.length;
/** scroll per plate step while the frame is stuck, in viewport heights */
const STEP_VH = 1.05;
/** the whole horizontal journey as vertical scroll, in svh (the wrapper is 100svh taller) */
const TRACK_SVH = Math.round((N - 1) * STEP_VH * 100);
/** fraction of every step (at each end) where the track rests on a plate */
const HOLD = 0.23;

/* ---- the space the desktop track moves through --------------------------- */
/** the lens: perspective distance as a multiple of the frame width (≈ a 47° field of view) */
const LENS = 1.15;
/** a plate one slot from the middle has fallen this far back (× frame width) … */
const FALL = 0.22;
/** … and has turned this far away from us, in degrees */
const TURN = 22;
/** closer to a slot than this (in plates), a plate is simply flat: no transform at all */
const REST = 0.0005;
/** an arriving plate starts its entrance when it is this close (in plates) */
const REVEAL_AT = 0.62;
/** plate 1 rides in with the frame from this far behind its plane (× frame width) */
const ENTRY = 0.18;
/**
 * A plate's layers by data-z: how far each stands off the plate's plane when
 * the plate is one slot away (px at a 1440px frame, + is toward the lens) and
 * the share of its light it has lost by then. Everything is 0 at rest.
 */
const LAYERS: Record<string, readonly [z: number, fog: number]> = {
  figure: [80, 0.15],
  caption: [20, 0.6],
  label: [-30, 0.7],
  statement: [-60, 0.6],
  body: [-120, 0.75],
  eq: [-190, 0.8],
  hint: [-260, 0.9],
};

/** the equation writes on left to right through a mask with a soft leading edge */
const WIPE_OFF = "linear-gradient(90deg, rgb(0,0,0) -24%, rgba(0,0,0,0) 0%)";
const WIPE_ON = "linear-gradient(90deg, rgb(0,0,0) 100%, rgba(0,0,0,0) 124%)";

export type PlateNav = (index: number) => void;

const pad = (i: number) => String(i).padStart(2, "0");
const clampIndex = (i: number) => Math.max(0, Math.min(N - 1, i));

/** scroll progress → track progress, resting on each plate, smoothstep between */
function dwell(p: number): number {
  const u = Math.min(Math.max(p, 0), 1) * (N - 1);
  const i = Math.min(N - 2, Math.floor(u));
  const g = Math.min(1, Math.max(0, (u - i - HOLD) / (1 - 2 * HOLD)));
  return (i + g * g * (3 - 2 * g)) / (N - 1);
}

/** the same ease-out the shared scrollToTarget() uses */
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);
/** keys that scroll the page natively (Space only when it does not press a control) */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
const PRESSABLE = "button, a[href], input, textarea, select, summary, [contenteditable], [role='button']";

type Layer = { style: CSSStyleDeclaration; z: number; fog: number };
type Rig = {
  el: HTMLElement;
  layers: Layer[];
  /** in transit: its transforms are being written */
  moving: boolean;
  /** it has given up the focus but is still in sight: its instrument frame stays drawn (data-hold) */
  framed: boolean;
  /** the edge it hinges on: 1 = its left (it is right of the middle), -1 = its right, 0 = none yet */
  side: number;
  /** its entrance (rebuilt by SplitText whenever the statement's lines re-break) */
  reveal: gsap.core.Timeline | null;
  shown: boolean;
};

export default function PlateTrack({ navRef }: { navRef: RefObject<PlateNav | null> }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const goRef = useRef<PlateNav>(() => {});
  const activeRef = useRef(0);
  const [active, setActive] = useState(0);
  /** the deck has come into view: the plate in focus powers on */
  const [live, setLive] = useState(false);
  const reduced = usePrefersReducedMotion();

  /** only touches React when the plate index actually changes */
  const commit = useCallback((i: number) => {
    if (i === activeRef.current) return;
    activeRef.current = i;
    setActive(i);
  }, []);

  const go = useCallback((i: number) => goRef.current(clampIndex(i)), []);

  useGSAP(
    () => {
      const wrap = wrapRef.current;
      const frame = frameRef.current;
      const track = trackRef.current;
      if (!wrap || !frame || !track) return;
      const plates = gsap.utils.toArray<HTMLElement>("[data-plate]", track);

      // The figures size their canvases from getBoundingClientRect(), which a
      // 3D transform on the plate would distort. This observer is created
      // here, in the layout effect, so it is always notified BEFORE theirs
      // (created in passive effects): the track flattens every plate first,
      // and the canvases then measure true boxes.
      let onBoxChange: (() => void) | null = null;
      const boxes = new ResizeObserver(() => onBoxChange?.());
      boxes.observe(frame);
      for (const el of gsap.utils.toArray<HTMLElement>("[data-z='figure']", track)) boxes.observe(el);

      /* ---------------------------------------------------------------- */
      /* desktop: the tracking shot                                        */
      /* ---------------------------------------------------------------- */
      const sticky = () => {
        const fill = fillRef.current;
        const setFill = fill ? gsap.quickSetter(fill, "scaleX") : null;
        if (fill) gsap.set(fill, { scaleX: 0, transformOrigin: "left center" });

        const rigs: Rig[] = plates.map((el) => ({
          el,
          layers: gsap.utils.toArray<HTMLElement>("[data-z]", el).map((layer) => {
            const [z, fog] = LAYERS[layer.dataset.z ?? ""] ?? [0, 0.5];
            return { style: layer.style, z, fog };
          }),
          moving: false,
          framed: false,
          side: 0,
          reveal: null,
          shown: false,
        }));

        // measured on refresh, never per frame
        let W = 1; // frame width
        let lens = 1; // perspective distance
        let fall = 0; // FALL in px
        let unit = 1; // scale of the layer offsets
        const measure = () => {
          W = frame.getBoundingClientRect().width || 1;
          lens = LENS * W;
          fall = FALL * W;
          unit = W / 1440;
          frame.style.perspective = `${lens.toFixed(1)}px`;
        };

        /** the track's position in plates: 0 … N - 1, an integer at rest */
        let u = 0;
        /** the plate nearest the middle (the one in focus) */
        let lead = 0;
        /**
         * Plate 1 has no neighbour to swing in from: it rides in with the
         * frame, straight up the lens axis. 1 = still far away (parked: not
         * shown, and no transform, so its canvas measures a true box),
         * 0 = arrived.
         */
        const entry = { far: 1 };

        /** back to a flat sheet: every style the track wrote is removed */
        const flat = (rig: Rig) => {
          if (!rig.moving) return;
          rig.moving = false;
          rig.side = 0;
          const s = rig.el.style;
          s.transform = "";
          s.transformOrigin = "";
          s.willChange = "";
          for (const l of rig.layers) {
            l.style.transform = "";
            l.style.opacity = "";
            l.style.willChange = "";
          }
        };

        /** every plate's place in space for the current `u` */
        const pose = () => {
          for (let i = 0; i < N; i++) {
            const rig = rigs[i];
            const d = i - u;
            const a = d < 0 ? -d : d;
            // a whole slot away it is out of frame; at its slot it is simply flat
            if (a >= 1) {
              flat(rig);
              if (rig.framed) {
                rig.framed = false;
                rig.el.removeAttribute("data-hold");
              }
              continue;
            }
            const far = i === 0 ? entry.far : 0;
            if (far >= 0.999 || (a < REST && far < 0.001)) {
              flat(rig);
              continue;
            }
            if (!rig.moving) {
              rig.moving = true;
              rig.el.style.willChange = "transform";
              for (const l of rig.layers) l.style.willChange = "transform, opacity";
            }
            const side = d > 0 ? 1 : -1;
            if (side !== rig.side) {
              rig.side = side;
              rig.el.style.transformOrigin = side > 0 ? "0% 50%" : "100% 50%";
            }
            // it turns rigidly with its travel (a drum), falls back softly at
            // first, and its layers come apart early and close late. All 0 at rest.
            const soft = a * a * (3 - 2 * a);
            const part = Math.max(a * (2 - a), far) * unit;
            const back = fall * soft;
            // the hinge edge keeps its place on screen while the plate recedes
            // along the line of sight, so neighbours stay joined at the seam
            const hinge = (d - 0.5 * side) * W;
            rig.el.style.transform = `translate3d(${((hinge * back) / lens).toFixed(2)}px,0,${(-back - ENTRY * W * far).toFixed(2)}px) rotateY(${(side * TURN * a).toFixed(3)}deg)`;
            const light = 1 - far;
            for (const l of rig.layers) {
              l.style.transform = `translate3d(0,0,${(l.z * part).toFixed(2)}px)`;
              l.style.opacity = ((1 - l.fog * soft) * light).toFixed(3);
            }
          }
        };

        /** play / rewind a plate's entrance */
        const show = (rig: Rig, want: boolean) => {
          if (want === rig.shown) return;
          rig.shown = want;
          if (want) rig.reveal?.timeScale(1).play();
          else rig.reveal?.timeScale(1.8).reverse();
        };

        /** THE writer: everything that depends on the track's position */
        const apply = (p: number) => {
          u = p * (N - 1);
          stageBus.plate = u;
          const x = -u * W;
          const near = Math.round(u);
          // at rest a plain 2D offset, so the resting plate is not held on a GPU layer
          track.style.transform =
            Math.abs(u - near) < REST ? (near ? `translate(${x.toFixed(2)}px)` : "") : `translate3d(${x.toFixed(2)}px,0,0)`;
          setFill?.(p);
          pose();
          // the plate that gives up the focus keeps its instrument frame drawn
          // (data-hold) until it is out of sight; only its light goes down
          if (near !== lead) {
            const was = rigs[lead];
            const a = Math.abs(lead - u);
            if (a < 1 && !was.framed) {
              was.framed = true;
              was.el.setAttribute("data-hold", "");
            }
            lead = near;
          }
          commit(near);
          // plates 2 … 5 enter as they come within reach from the right and
          // rewind if they leave that way again (plate 1 enters with the frame)
          for (let i = 1; i < N; i++) show(rigs[i], i - u < REVEAL_AT);
        };

        // entrances: label, statement lines, body, caption, the equation
        // writing on a beat after the lines, then the hint. Opacity, not
        // visibility: a plate that has not arrived yet is still read out by
        // assistive technology in document order.
        rigs.forEach((rig) => {
          const q = gsap.utils.selector(rig.el);
          const statement = q("[data-plate-statement]")[0] as HTMLElement | undefined;
          if (!statement) return;
          SplitText.create(statement, {
            type: "lines",
            mask: "lines",
            autoSplit: true,
            aria: "none",
            onSplit(self) {
              openMasks(self);
              const tl = gsap.timeline({ paused: true, defaults: { ease: "glide" } });
              tl.from(q("[data-plate-label] > *"), { opacity: 0, y: 8, duration: 0.7, stagger: 0.07 }, 0)
                .from(self.lines, { yPercent: 130, duration: 1.15, stagger: 0.085 }, 0.05)
                .from(q("[data-plate-body]"), { opacity: 0, y: 14, duration: 1.1 }, 0.28)
                .from(q("[data-plate-caption] > *"), { opacity: 0, y: 6, duration: 0.8, stagger: 0.06 }, 0.4)
                .fromTo(
                  q("[data-plate-eq] > *"),
                  { maskImage: WIPE_OFF },
                  { maskImage: WIPE_ON, duration: 1.1, clearProps: "maskImage" },
                  0.6,
                )
                .from(q("[data-plate-hint] > *"), { opacity: 0, duration: 0.8 }, 1);
              rig.reveal = tl;
              if (rig.shown) tl.progress(1);
              // a re-split hands the new timeline the old one's time, paused:
              // send it on its way again
              gsap.delayedCall(0, () => {
                if (rig.reveal !== tl) return;
                if (rig.shown) tl.play();
                else tl.reverse();
              });
              return tl;
            },
          });
        });

        // damped follow of the dwell-mapped scroll progress (≈ scrub: 0.9)
        const proxy = { p: 0 };
        const toP = gsap.quickTo(proxy, "p", {
          duration: 0.9,
          ease: "power3",
          onUpdate: () => apply(proxy.p),
        });
        // a quicker, direct glide of the track (keyboard focus); while it runs
        // the scroll follower above is paused and yields to it
        let glide: gsap.core.Tween | null = null;
        // QA (development only): the track is held at a position for a screenshot
        let held = false;

        // the frame is sticky inside `wrap`, so the stuck range is exactly the
        // wrapper's: from its top at the viewport top to its bottom at the bottom
        const st = ScrollTrigger.create({
          trigger: wrap,
          start: "top top",
          end: "bottom bottom",
          onUpdate: (self) => {
            if (!glide && !held) toP(dwell(self.progress));
          },
          onRefresh: (self) => {
            measure();
            glide?.kill();
            glide = null;
            const p = held ? proxy.p : dwell(self.progress);
            if (!held) toP(p, p);
            apply(p);
          },
        });
        // plate 1 arrives with the frame itself: it comes up the lens axis out
        // of the dark while its entrance plays, and the deck powers on. Going
        // back above the track, it withdraws the same way.
        const first = rigs[0];
        first.el.style.opacity = "0";
        let arrived = false;
        let ride: gsap.core.Tween | null = null;
        const arrive = (v: boolean) => {
          if (v === arrived) return;
          arrived = v;
          setLive(v);
          show(first, v);
          ride?.kill();
          if (v) first.el.style.opacity = "";
          ride = gsap.to(entry, {
            far: v ? 0 : 1,
            duration: v ? 1.6 : 0.7,
            ease: v ? "glide" : "power2.in",
            onUpdate: pose,
            onComplete: () => {
              if (!v) first.el.style.opacity = "0";
              pose();
            },
          });
        };
        ScrollTrigger.create({
          trigger: wrap,
          start: "top 62%",
          end: "max",
          onEnter: () => arrive(true),
          onLeaveBack: () => arrive(false),
          onRefresh: (self) => arrive(self.progress > 0),
        });

        onBoxChange = () => {
          // canvases are about to re-measure: hand them flat plates (the next
          // refresh, or the follower's next tick, puts the space back)
          for (const rig of rigs) flat(rig);
        };

        /** the page scroll at which plate i rests centred in the frame */
        const restY = (i: number) => st.start + (i / (N - 1)) * (st.end - st.start);

        /* page scrolls this track starts itself are tagged, so input can take over */
        const ours = () => {
          const lenis = getLenis();
          return !!lenis && lenis.isScrolling === "smooth" && lenis.userData?.plateTrack === true;
        };
        const release = () => {
          window.removeEventListener("scroll", yieldToScrollbar);
          if (!ours()) return;
          const lenis = getLenis();
          // stop() + start() is Lenis' public way to drop an animation where it is
          lenis?.stop();
          lenis?.start();
        };
        // a scrollbar drag raises no pointer event on the page; it shows up as
        // the scroll position leaving the path our animation is writing
        function yieldToScrollbar() {
          const lenis = getLenis();
          if (!lenis || !ours()) window.removeEventListener("scroll", yieldToScrollbar);
          else if (Math.abs(window.scrollY - lenis.animatedScroll) > 2) release();
        }
        const pageTo = (y: number, duration: number, easing: (t: number) => number) => {
          const lenis = getLenis();
          if (lenis) {
            lenis.scrollTo(y, { duration, easing, userData: { plateTrack: true } });
            window.addEventListener("scroll", yieldToScrollbar, { passive: true });
          } else scrollToTarget(y, { duration });
        };
        const onKey = (e: KeyboardEvent) => {
          if (!SCROLL_KEYS.has(e.key) || e.defaultPrevented) return;
          if (e.key === " " && (e.target as Element | null)?.closest?.(PRESSABLE)) return;
          release();
        };
        // a finger on the page takes the scroll (a mouse press does not scroll;
        // a scrollbar drag is caught above). If it lifts without scrolling, the
        // rest below is looked at again.
        let touched = false;
        let recheck: gsap.core.Tween | null = null;
        const onTouchDown = (e: PointerEvent) => {
          if (e.pointerType === "mouse") return;
          touched = ours();
          recheck?.kill();
          release();
        };
        const onTouchUp = (e: PointerEvent) => {
          if (e.pointerType === "mouse" || !touched) return;
          touched = false;
          recheck = gsap.delayedCall(0.3, () => {
            if (!ScrollTrigger.isScrolling()) onScrollEnd();
          });
        };
        window.addEventListener("keydown", onKey, true);
        window.addEventListener("pointerdown", onTouchDown, true);
        window.addEventListener("pointerup", onTouchUp, true);
        window.addEventListener("pointercancel", onTouchUp, true);

        goRef.current = (i) => {
          scrollToTarget(restY(i), { duration: 1.3 });
        };
        navRef.current = (i) => goRef.current(clampIndex(i));

        // keyboard: focusing a control on a plate that is not resting in view
        // (another plate, mid-travel, or the frame not stuck yet / any more)
        // glides that plate into view straight away: the track moves on its
        // own quick glide while the page scroll catches up underneath.
        // A click on the resting plate does nothing.
        const settle = (i: number) => {
          const p = i / (N - 1);
          pageTo(restY(i), 0.6, easeOutQuart);
          toP.tween.pause();
          glide?.kill();
          glide = gsap.to(proxy, {
            p,
            duration: 0.45,
            ease: "glide",
            onUpdate: () => apply(proxy.p),
            onComplete: () => {
              glide = null;
              // hand back to the scroll follower, from where the glide ended
              toP(dwell(st.progress), proxy.p);
            },
          });
        };
        let focusRaf = 0;
        const onFocus = (e: FocusEvent) => {
          const plate = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-plate]");
          if (!plate) return;
          const i = Number(plate.dataset.plate);
          cancelAnimationFrame(focusRaf);
          // one frame later: a native scroll-into-view (frame not stuck) has
          // landed and Lenis has synced to it, so the glide starts from there
          focusRaf = requestAnimationFrame(() => {
            const y = window.scrollY;
            const engaged = y >= st.start - 2 && y <= st.end + 2;
            const resting = !glide && Math.abs(u - i) < 0.004;
            if (!engaged || !resting) settle(i);
          });
        };
        frame.addEventListener("focusin", onFocus);

        // rest: a reader who stops while the track is travelling between two
        // plates is carried on to the plate they were heading for (the last
        // scroll direction), so a slow reader always makes progress and is
        // never pulled back, and a plate never comes to rest half-turned.
        // Inside the holds the track is already at rest.
        const easeInOut = gsap.parseEase("power2.inOut");
        function onScrollEnd() {
          if (glide || held || !st.isActive) return;
          const v = st.progress * (N - 1);
          const i = Math.min(N - 2, Math.floor(v));
          const g = v - i;
          if (g <= HOLD || g >= 1 - HOLD) return;
          const y = restY(st.direction < 0 ? i : i + 1);
          const steps = Math.abs(y - st.scroll()) / ((st.end - st.start) / (N - 1));
          pageTo(y, 0.55 + 0.6 * steps, easeInOut);
        }
        ScrollTrigger.addEventListener("scrollEnd", onScrollEnd);

        // QA hook (development only), like window.__stageBus: hold the track
        // at a position in plates (e.g. 1.5 = halfway from plate 2 to 3) so a
        // headless probe can photograph a pose; null hands it back to the scroll
        type QA = { __plateTrack?: { hold: (at: number | null) => void } };
        if (process.env.NODE_ENV === "development") {
          (window as unknown as QA).__plateTrack = {
            hold(at) {
              held = at !== null;
              glide?.kill();
              glide = null;
              if (at === null) toP(dwell(st.progress), proxy.p);
              else {
                toP.tween.pause();
                proxy.p = Math.min(N - 1, Math.max(0, at)) / (N - 1);
                apply(proxy.p);
              }
            },
          };
        }

        return () => {
          onBoxChange = null;
          frame.removeEventListener("focusin", onFocus);
          window.removeEventListener("keydown", onKey, true);
          window.removeEventListener("pointerdown", onTouchDown, true);
          window.removeEventListener("pointerup", onTouchUp, true);
          window.removeEventListener("pointercancel", onTouchUp, true);
          window.removeEventListener("scroll", yieldToScrollbar);
          recheck?.kill();
          ScrollTrigger.removeEventListener("scrollEnd", onScrollEnd);
          cancelAnimationFrame(focusRaf);
          glide?.kill();
          glide = null;
          ride?.kill();
          entry.far = 0;
          first.el.style.opacity = "";
          for (const rig of rigs) {
            flat(rig);
            rig.el.removeAttribute("data-hold");
          }
          track.style.transform = "";
          frame.style.perspective = "";
          delete (window as unknown as QA).__plateTrack;
          goRef.current = () => {};
        };
      };

      /* ---------------------------------------------------------------- */
      /* <1024px: swipe carousel                                           */
      /* ---------------------------------------------------------------- */
      const carousel = () => {
        track.tabIndex = 0; // arrow keys scroll a focused scroll-snap container
        // the slide's own arrival beat: its equation writes on as it takes
        // focus (its figure powers on with it, in CSS) and is taken back as it
        // gives focus away
        const eqs = plates.map((p) => p.querySelector<HTMLElement>("[data-plate-eq] > *"));
        gsap.set(eqs, { maskImage: WIPE_OFF });
        let lit = -1;
        const beat = (i: number) => {
          if (i === lit) return;
          const from = eqs[lit];
          const to = eqs[i];
          lit = i;
          if (from) {
            gsap.fromTo(
              from,
              { maskImage: WIPE_ON },
              { maskImage: WIPE_OFF, duration: 0.4, ease: "power2.in", overwrite: true },
            );
          }
          if (to) {
            gsap.fromTo(
              to,
              { maskImage: WIPE_OFF },
              { maskImage: WIPE_ON, duration: 1.1, delay: 0.25, ease: "glide", clearProps: "maskImage", overwrite: true },
            );
          }
        };
        let inView = false;

        const ratios = new Array<number>(N).fill(0);
        const io = new IntersectionObserver(
          (entries) => {
            for (const en of entries) {
              const i = plates.indexOf(en.target as HTMLElement);
              if (i >= 0) ratios[i] = en.intersectionRatio;
            }
            let best = activeRef.current;
            for (let i = 0; i < N; i++) if (ratios[i] > ratios[best] + 0.02) best = i;
            commit(best);
            if (inView) beat(best);
          },
          { root: track, threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] },
        );
        plates.forEach((p) => io.observe(p));

        // the deck powers on as it scrolls into view
        ScrollTrigger.create({
          trigger: track,
          start: "top 82%",
          once: true,
          onEnter: () => {
            inView = true;
            setLive(true);
            beat(activeRef.current);
          },
        });

        // the film follows the swipe: the slide position as a fraction (an
        // integer whenever the deck rests on a slide)
        let first = 0;
        let pitch = 1;
        const measure = () => {
          first = plates[0].offsetLeft - (track.clientWidth - plates[0].offsetWidth) / 2;
          pitch = Math.max(1, plates[1].offsetLeft - plates[0].offsetLeft);
        };
        const publish = () => {
          const v = Math.min(N - 1, Math.max(0, (track.scrollLeft - first) / pitch));
          const r = Math.round(v);
          stageBus.plate = Math.abs(v - r) < 0.02 ? r : v;
        };
        onBoxChange = () => {
          measure();
          publish();
        };
        measure();
        publish();
        track.addEventListener("scroll", publish, { passive: true });

        goRef.current = (i) => {
          const s = plates[i];
          if (!s) return;
          track.scrollTo({ left: s.offsetLeft - (track.clientWidth - s.offsetWidth) / 2, behavior: "smooth" });
        };
        navRef.current = (i) => {
          scrollToTarget(track, { offset: -88 });
          goRef.current(clampIndex(i));
        };

        // one entrance for the deck: statements rise as it scrolls into view
        plates.forEach((plate) => {
          const statement = plate.querySelector<HTMLElement>("[data-plate-statement]");
          if (!statement) return;
          SplitText.create(statement, {
            type: "lines",
            mask: "lines",
            autoSplit: true,
            aria: "none",
            onSplit: (self) => {
              openMasks(self);
              return gsap.from(self.lines, {
                yPercent: 130,
                duration: 1.1,
                stagger: 0.08,
                ease: "glide",
                scrollTrigger: { trigger: track, start: "top 82%", once: true },
              });
            },
          });
        });

        return () => {
          onBoxChange = null;
          io.disconnect();
          track.removeEventListener("scroll", publish);
          track.removeAttribute("tabindex");
          // the beats run outside this context: stop them and leave no mask behind
          gsap.killTweensOf(eqs);
          gsap.set(eqs, { clearProps: "maskImage" });
          goRef.current = () => {};
        };
      };

      /* ---------------------------------------------------------------- */
      /* reduced motion: vertical stack, still frames                      */
      /* ---------------------------------------------------------------- */
      const stacked = () => {
        const ratios = new Array<number>(N).fill(0);
        const io = new IntersectionObserver(
          (entries) => {
            for (const en of entries) {
              const i = plates.indexOf(en.target as HTMLElement);
              if (i >= 0) ratios[i] = en.intersectionRatio;
            }
            let best = activeRef.current;
            for (let i = 0; i < N; i++) if (ratios[i] > ratios[best] + 0.02) best = i;
            commit(best);
          },
          { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] },
        );
        plates.forEach((p) => io.observe(p));
        // the film shows the plate under the middle of the viewport (a
        // zero-height band there; above / below the stack it keeps the last one)
        const mid = new IntersectionObserver(
          (entries) => {
            for (const en of entries) {
              if (en.isIntersecting) stageBus.plate = plates.indexOf(en.target as HTMLElement);
            }
          },
          { rootMargin: "-50% 0px -50% 0px" },
        );
        plates.forEach((p) => mid.observe(p));
        goRef.current = (i) => {
          const s = plates[i];
          if (s) scrollToTarget(s, { offset: -24, immediate: true });
        };
        navRef.current = (i) => goRef.current(clampIndex(i));
        return () => {
          io.disconnect();
          mid.disconnect();
          goRef.current = () => {};
        };
      };

      const mm = gsap.matchMedia();
      // NB: a conditions handler only runs while at least one query matches,
      // so desktop and mobile are both listed (exactly one is always true)
      mm.add(
        {
          desktop: "(min-width: 1024px)",
          mobile: "(max-width: 1023.98px)",
          reduce: "(prefers-reduced-motion: reduce)",
        },
        (ctx) => {
          const { desktop, reduce } = ctx.conditions as { desktop: boolean; reduce: boolean };
          if (reduce) return stacked();
          if (desktop) return sticky();
          return carousel();
        },
      );

      return () => {
        mm.revert();
        boxes.disconnect();
        navRef.current = null;
      };
    },
    { scope: rootRef },
  );

  return (
    <div ref={rootRef} className="relative">
      {/* ≥1024px: the scroll length of the horizontal journey (100svh + TRACK_SVH);
          the frame inside sticks to the viewport for exactly that long */}
      <div
        ref={wrapRef}
        style={{ "--plate-scroll": `${TRACK_SVH}svh` } as CSSProperties}
        className="relative lg:h-[calc(100svh+var(--plate-scroll))] [.reduced_&]:h-auto"
      >
        <div
          ref={frameRef}
          className="relative lg:sticky lg:top-0 lg:h-[100svh] lg:overflow-clip [.reduced_&]:relative [.reduced_&]:h-auto [.reduced_&]:overflow-visible"
        >
          <div
            ref={trackRef}
            role="region"
            aria-label="Five ways of thinking"
            data-lenis-prevent-horizontal=""
            className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-[6vw] [scrollbar-width:none] lg:h-full lg:snap-none lg:gap-0 lg:overflow-visible lg:px-0 lg:transform-3d [.reduced_&]:flex-col [.reduced_&]:gap-0 [.reduced_&]:overflow-visible [.reduced_&]:px-0 [.reduced_&]:snap-none [.reduced_&]:transform-flat [&::-webkit-scrollbar]:hidden"
          >
            {PLATES.map((plate, i) => {
              const Viz = VIZ[plate.key];
              // powered: in focus, once the deck is in view (the stack is all stills)
              const on = active === i && (live || reduced);
              return (
                <PlateSlide key={plate.key} plate={plate} index={i} on={on} reduced={reduced}>
                  <Viz active={on} />
                </PlateSlide>
              );
            })}
          </div>

          {/* desktop track chrome: progress line, five labelled stops, N / 5 */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[clamp(3.5rem,8.5vh,5.25rem)] z-10 hidden lg:block [.reduced_&]:hidden">
            <div className="gutter">
              <div className="frame flex items-start gap-8 xl:gap-12">
                <p className="mono-label tnum w-[7.5rem] shrink-0 text-mute">
                  Plate <span className="text-paper">{pad(active + 1)}</span> / {pad(N)}
                </p>
                <div className="relative h-11 flex-1">
                  <span aria-hidden="true" className="absolute inset-x-0 top-[5px] h-px bg-line-strong" />
                  <span ref={fillRef} aria-hidden="true" className="absolute inset-x-0 top-[5px] h-px bg-violet" />
                  {PLATES.map((plate, i) => {
                    const edge = i === 0 ? "start" : i === N - 1 ? "end" : "mid";
                    const on = i === active;
                    return (
                      <button
                        key={plate.key}
                        type="button"
                        onClick={() => go(i)}
                        aria-label={`Go to plate ${i + 1} of ${N}: ${plate.label}`}
                        aria-current={on ? "step" : undefined}
                        style={{ left: `${(i / (N - 1)) * 100}%` }}
                        className={`group pointer-events-auto absolute top-0 flex flex-col pb-2 ${
                          edge === "start"
                            ? "items-start"
                            : edge === "end"
                              ? "-translate-x-full items-end"
                              : "-translate-x-1/2 items-center"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`block h-[11px] w-px transition-colors duration-500 ${on || i < active ? "bg-violet" : "bg-line-strong"}`}
                        />
                        <span
                          className={`mono-label mt-2 whitespace-nowrap transition-colors duration-500 ${
                            on ? "text-paper" : "text-dim group-hover:text-fog"
                          }`}
                        >
                          <span className="tnum">{`02.${i + 1}`}</span>
                          {/* the five labels only fit side by side from ~1440px */}
                          <span className="hidden min-[90rem]:inline">{` ${plate.label}`}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* carousel controls (<1024px) */}
      <div className="gutter mt-6 flex items-center justify-between gap-4 lg:hidden [.reduced_&]:hidden">
        <div className="flex items-center gap-3">
          <div className="-ml-2 flex items-center">
            {PLATES.map((plate, i) => (
              <button
                key={plate.key}
                type="button"
                onClick={() => go(i)}
                aria-label={`Plate ${i + 1} of ${N}: ${plate.label}`}
                aria-current={i === active ? "true" : undefined}
                className="grid h-11 w-7 place-items-center"
              >
                <span
                  aria-hidden="true"
                  className={`block h-1.5 rounded-full transition-[width,background-color] duration-500 ${
                    i === active ? "w-4 bg-violet" : "w-1.5 bg-dim"
                  }`}
                />
              </button>
            ))}
          </div>
          <p className="mono-label tnum text-mute" aria-hidden="true">
            <span className="text-paper">{pad(active + 1)}</span> / {pad(N)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => go(active - 1)}
            disabled={active === 0}
            aria-label="Previous plate"
            className="grid h-11 w-11 place-items-center border border-line-strong text-fog transition-colors duration-300 hover:text-paper disabled:opacity-30"
          >
            <span aria-hidden="true">←</span>
          </button>
          <button
            type="button"
            onClick={() => go(active + 1)}
            disabled={active === N - 1}
            aria-label="Next plate"
            className="grid h-11 w-11 place-items-center border border-line-strong text-fog transition-colors duration-300 hover:text-paper disabled:opacity-30"
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {`Plate ${active + 1} of ${N}: ${PLATES[active].label}`}
      </p>
    </div>
  );
}

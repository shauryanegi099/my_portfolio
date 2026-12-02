"use client";

/**
 * <AboutHud> — the fixed instrument frame around the /about film (z-40).
 * Pointer events only on its controls; everything else is aria-hidden.
 *
 * Desktop (≥1024)
 *   left + bottom edges  faint axis rulers in "world units" (−1..1, y up),
 *                        ticks every 10vh/10vw (+ half-ticks), labelled at
 *                        +0.6 / 0.0 / −0.6 along y; a violet marker on
 *                        each ruler tracks the pointer. Full strength during
 *                        the opening, 30% afterwards.
 *   right edge (≥1200)   chapter rail: ticks placed at each chapter's REAL
 *                        position along the page, a violet progress fill,
 *                        and (≥1280, where the gutter has room) the active
 *                        chapter written vertically beside its tick
 *                        (decodes on change). Ticks are buttons.
 *                        Below 1200 the gutter (~35-40px) is too narrow to
 *                        keep the rail off full-bleed content, so the thin
 *                        top progress bar takes over and the CH readout
 *                        carries the chapter.
 *   bottom-left          process line: status-dot · pid 1 · handle · running
 *                        · session uptime (direct DOM write, 1 Hz)
 *   bottom-right         pointer coordinates (fine pointers) + CH 02 / 05
 *   Both bottom corners yield to the page: while chapter text sits under one,
 *   it fades out until the text has passed (never overprints what you read).
 * Touch layouts (<1024)  top progress bar + chapter label only (content runs
 *                        full width there and scrolls under the bottom edge,
 *                        so nothing permanent lives in that band)
 * Below 1024 the chapter label is a small solid tag that appears on each
 * chapter change (decoding) and clears once the scroll has been still for a
 * moment, so it travels with you and never parks on the text you stopped for.
 *
 * The top 64px band belongs to the SiteHeader. The axes appear at ~0.2s,
 * the rest at ~1s (or as the page-transition overlay opens). On the last
 * screen the bottom corners hand over to Chapter 05's own process strip.
 *
 * data-hud-zone ("bottom" | "right") marks the boxes whose bands MathDrift
 * keeps its fragments out of (measured, so they follow every breakpoint).
 */
import { useEffect, useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { site } from "@/content/site";
import { scrollToTarget } from "@/components/system/SmoothScroll";
import { CHAPTER_TOTAL, HUD_SECTIONS } from "./hud/sections";
import { chapterSnapshot, subscribeChapters } from "./hud/tracker";
import { whenPageRevealed } from "./hud/pageReveal";
import { formatAxis, formatSigned, formatUptime } from "./hud/format";
import { stageBus } from "./stage/stageBus";

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>_-+*";
const LAST = HUD_SECTIONS.length - 1;
/**
 * Rulers: a major tick every 10% of the viewport (0.2 world units) with a
 * fainter half-tick between; the corners stay clear for the HUD readouts.
 */
const TICKS = Array.from({ length: 17 }, (_, i) => Math.round((0.1 + i * 0.05) * 100) / 100);
const isMajor = (f: number) => Math.round(f * 100) % 10 === 0;
/** y-axis labels sit on major ticks: +0.6 / 0.0 / −0.6 */
const LABELLED = [0.2, 0.5, 0.8];

const railText = (i: number) => `${HUD_SECTIONS[i].index} · ${HUD_SECTIONS[i].label}`;

export default function AboutHud() {
  const root = useRef<HTMLDivElement>(null);
  const axes = useRef<HTMLDivElement>(null);
  const axesDim = useRef<HTMLDivElement>(null);
  const markX = useRef<HTMLSpanElement>(null);
  const markY = useRef<HTMLSpanElement>(null);
  const rail = useRef<HTMLElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const railLabel = useRef<HTMLSpanElement>(null);
  const proc = useRef<HTMLDivElement>(null);
  const procFace = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const readoutFace = useRef<HTMLDivElement>(null);
  const coordX = useRef<HTMLSpanElement>(null);
  const coordY = useRef<HTMLSpanElement>(null);
  const chIndex = useRef<HTMLSpanElement>(null);
  const barWrap = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const compact = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const compactInner = useRef<HTMLSpanElement>(null);
  const compactIndex = useRef<HTMLSpanElement>(null);
  const compactLabel = useRef<HTMLSpanElement>(null);

  /* 1. Entrance + axis dimming (owned by this component's gsap context) */
  useGSAP(
    (_ctx, contextSafe) => {
      const el = root.current;
      if (!el || !contextSafe) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const groups = [rail.current, proc.current, readout.current, barWrap.current, compact.current].filter(
        (n): n is HTMLElement => !!n,
      );

      gsap.set(el, { visibility: "visible" });

      // The last screen of the page carries Chapter 05's own process strip:
      // hand the bottom corners over to it instead of stacking two of them.
      const mainEl = document.getElementById("main");
      if (mainEl && band.current) {
        if (reduce) {
          ScrollTrigger.create({
            trigger: mainEl,
            start: "bottom bottom+=280",
            refreshPriority: -50,
            onEnter: () => gsap.set(band.current, { autoAlpha: 0 }),
            onLeaveBack: () => gsap.set(band.current, { autoAlpha: 1 }),
          });
        } else {
          gsap.fromTo(
            band.current,
            { autoAlpha: 1 },
            {
              autoAlpha: 0,
              ease: "none",
              scrollTrigger: {
                trigger: mainEl,
                start: "bottom bottom+=420",
                end: "bottom bottom+=140",
                scrub: true,
                refreshPriority: -50,
              },
            },
          );
        }
      }

      if (reduce) {
        gsap.set([axes.current, ...groups], { autoAlpha: 1 });
        return;
      }
      gsap.set([axes.current, ...groups], { autoAlpha: 0 });

      const show = contextSafe((afterTransition: boolean) => {
        gsap.to(axes.current, { autoAlpha: 1, duration: 1.6, delay: afterTransition ? 0 : 0.2, ease: "glide" });
        gsap.to(groups, {
          autoAlpha: 1,
          duration: 1.2,
          delay: afterTransition ? 0.45 : 1.05,
          stagger: 0.09,
          ease: "glide",
        });
      });
      const cancel = whenPageRevealed(show);

      // the rulers belong to the opening; afterwards they recede to 30%
      const openingEl = document.getElementById("opening");
      if (openingEl) {
        gsap.fromTo(
          axesDim.current,
          { opacity: 1 },
          {
            opacity: 0.3,
            ease: "none",
            scrollTrigger: { trigger: openingEl, start: "top top", end: "bottom 35%", scrub: true },
          },
        );
      }

      return () => cancel();
    },
    { scope: root },
  );

  /* 2. Chapter tracking (shared trigger: subscribe outside any gsap context) */
  useEffect(() => {
    const nav = rail.current;
    const label = railLabel.current;
    if (!nav || !label) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const items = Array.from(nav.querySelectorAll<HTMLLIElement>("[data-rail-item]"));
    const ticks = items.map((li) => li.querySelector<HTMLElement>("[data-tick]"));
    const buttons = items.map((li) => li.querySelector<HTMLButtonElement>("button"));
    const setFill = fill.current ? gsap.quickSetter(fill.current, "scaleY") : null;
    const setBar = bar.current ? gsap.quickSetter(bar.current, "scaleX") : null;

    let starts: readonly number[] = HUD_SECTIONS.map((_, i) => i / LAST);
    let active = 0;

    // Below 1024 the chapter tag travels with you and clears when you stop to
    // read: it appears on each chapter change (decoding) and leaves once the
    // scroll has been still for a moment, never parking on the text you
    // stopped for. Scroll updates only stamp a time; no tween per scroll.
    const chip = compactInner.current;
    const MIN_HOLD = 2.2;
    const IDLE = 1.4;
    let firstCall: gsap.core.Tween | null = null;
    let hideCall: gsap.core.Tween | null = null;
    let lastMove = 0;
    if (chip) gsap.set(chip, { autoAlpha: 0 });
    const hideChip = () => {
      if (!chip) return;
      const idle = (performance.now() - lastMove) / 1000;
      if (idle < IDLE) {
        hideCall = gsap.delayedCall(IDLE - idle, hideChip);
        return;
      }
      hideCall = null;
      gsap.to(chip, { autoAlpha: 0, duration: 0.8, ease: "power2.inOut", overwrite: true });
    };
    const announce = () => {
      if (!chip) return;
      gsap.to(chip, { autoAlpha: 1, duration: 0.45, ease: "power2.out", overwrite: true });
      hideCall?.kill();
      hideCall = gsap.delayedCall(MIN_HOLD, hideChip);
    };

    const placeLabel = (animate: boolean) => {
      const s = starts[active];
      const y = (Number.isFinite(s) ? s : active / LAST) * nav.clientHeight + 12;
      if (animate && !reduce) gsap.to(label, { y, duration: 1.1, ease: "glide", overwrite: "auto" });
      else gsap.set(label, { y });
    };

    const write = (el: HTMLElement | null, text: string, animate: boolean) => {
      if (!el) return;
      if (!animate || reduce) {
        gsap.killTweensOf(el);
        el.textContent = text;
        return;
      }
      gsap.to(el, {
        duration: 0.9,
        ease: "none",
        overwrite: true,
        scrambleText: { text, chars: CHARS, speed: 0.6, revealDelay: 0.12 },
      });
    };

    const unsubscribe = subscribeChapters({
      onLayout: (next) => {
        starts = next;
        items.forEach((li, i) => {
          const v = next[i];
          li.hidden = !Number.isFinite(v);
          li.style.top = `${(Number.isFinite(v) ? v : i / LAST) * 100}%`;
        });
        placeLabel(false);
      },
      onProgress: (p) => {
        setFill?.(p);
        setBar?.(p);
        lastMove = performance.now();
      },
      onActive: (i, previous) => {
        active = i;
        const animate = previous >= 0;
        ticks.forEach((t, k) => t?.setAttribute("data-state", k === i ? "active" : k < i ? "past" : "future"));
        buttons.forEach((b, k) => {
          if (!b) return;
          if (k === i) b.setAttribute("aria-current", "true");
          else b.removeAttribute("aria-current");
        });
        if (chIndex.current) chIndex.current.textContent = HUD_SECTIONS[i].index;
        if (compactIndex.current) compactIndex.current.textContent = HUD_SECTIONS[i].index;
        write(label, railText(i), animate);
        write(compactLabel.current, HUD_SECTIONS[i].label, animate);
        placeLabel(animate);
        if (animate) announce();
        else {
          firstCall?.kill();
          firstCall = gsap.delayedCall(1.1, announce);
        }
      },
    });

    const onResize = () => placeLabel(false);
    window.addEventListener("resize", onResize, { passive: true });
    const scrambled = [label, compactLabel.current].filter((n): n is HTMLSpanElement => !!n);
    return () => {
      unsubscribe();
      window.removeEventListener("resize", onResize);
      firstCall?.kill();
      hideCall?.kill();
      if (chip) gsap.killTweensOf(chip);
      gsap.killTweensOf(scrambled);
    };
  }, []);

  /* 3. Session uptime (time since the page was loaded), 1 Hz, no React state */
  useEffect(() => {
    const el = clock.current;
    if (!el) return;
    let last = "";
    const write = () => {
      const text = formatUptime(performance.now());
      if (text !== last) {
        last = text;
        el.textContent = text;
      }
    };
    write();
    const id = window.setInterval(write, 250);
    return () => window.clearInterval(id);
  }, []);

  /* 4. Pointer coordinates + ruler markers (fine pointers only) */
  useEffect(() => {
    const xEl = coordX.current;
    const yEl = coordY.current;
    const mx = markX.current;
    const my = markY.current;
    if (!xEl || !yEl || !mx || !my) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const toX = gsap.quickTo(mx, "x", { duration: reduce ? 0.01 : 0.35, ease: "power3.out" });
    const toY = gsap.quickTo(my, "y", { duration: reduce ? 0.01 : 0.35, ease: "power3.out" });

    let tx = 0;
    let ty = 0;
    let dx = 0;
    let dy = 0;
    let lastX = "";
    let lastY = "";
    let ticking = false;
    let shown = false;

    const writeValues = () => {
      const sx = formatSigned(dx);
      const sy = formatSigned(dy);
      if (sx !== lastX) {
        lastX = sx;
        xEl.textContent = sx;
      }
      if (sy !== lastY) {
        lastY = sy;
        yEl.textContent = sy;
      }
    };
    const tick = () => {
      dx += (tx - dx) * 0.24;
      dy += (ty - dy) * 0.24;
      if (Math.abs(tx - dx) < 4e-4 && Math.abs(ty - dy) < 4e-4) {
        dx = tx;
        dy = ty;
        gsap.ticker.remove(tick);
        ticking = false;
      }
      writeValues();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      tx = (e.clientX / window.innerWidth) * 2 - 1;
      ty = -((e.clientY / window.innerHeight) * 2 - 1);
      toX(e.clientX);
      toY(e.clientY);
      if (!shown) {
        shown = true;
        gsap.to([mx, my], { opacity: 1, duration: 0.5 });
      }
      if (reduce) {
        dx = tx;
        dy = ty;
        writeValues();
        return;
      }
      if (!ticking) {
        ticking = true;
        gsap.ticker.add(tick);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      gsap.ticker.remove(tick);
      gsap.killTweensOf([mx, my]);
    };
  }, []);

  /* 5. The bottom corners yield to the page: while a chapter's text sits under
     the process line or the readout, that corner fades out until the text has
     passed, so the instrument never overprints what you read. One
     IntersectionObserver per corner whose root IS the corner (negative
     rootMargin): the browser does the geometry, nothing is measured per frame. */
  useEffect(() => {
    const mainEl = document.getElementById("main");
    const corners: [HTMLElement, HTMLElement][] = [];
    if (proc.current && procFace.current) corners.push([proc.current, procFace.current]);
    if (readout.current && readoutFace.current) corners.push([readout.current, readoutFace.current]);
    if (!mainEl || !corners.length) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const TEXT = "p, h1, h2, h3, h4, li, dt, dd, blockquote, figcaption";
    const PAD = 10;
    // only what can be seen counts (chapters hide phases with autoAlpha)
    const seen = (el: Element) =>
      typeof el.checkVisibility !== "function" || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });

    const setYield = (face: HTMLElement, on: boolean) => {
      if (reduce) gsap.set(face, { opacity: on ? 0 : 1 });
      else if (on) gsap.to(face, { opacity: 0, duration: 0.3, ease: "power2.out", overwrite: true });
      else gsap.to(face, { opacity: 1, duration: 0.8, delay: 0.2, ease: "power2.inOut", overwrite: true });
    };

    let observers: IntersectionObserver[] = [];
    let checks: (() => void)[] = [];
    const build = () => {
      observers.forEach((o) => o.disconnect());
      observers = [];
      checks = [];
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // leaf text blocks: a container (a record item, a list row with a
      // paragraph) is represented by the blocks inside it, not by its box
      const blocks = Array.from(mainEl.querySelectorAll(TEXT)).filter((el) => !el.querySelector(TEXT));
      corners.forEach(([box, face]) => {
        const r = box.getBoundingClientRect();
        if (r.width < 1) {
          setYield(face, false); // corner not shown at this size
          return;
        }
        const inset = [r.top - PAD, vw - r.right - PAD, vh - r.bottom - PAD, r.left - PAD];
        const rootMargin = inset.map((v) => `${-Math.max(0, Math.round(v))}px`).join(" ");
        const under = new Set<Element>();
        // unknown until the observer's first (initial) report, which always applies
        let yielded: boolean | null = null;
        const check = () => {
          let next = false;
          // under a closed letterbox the bar already covers the page here: the
          // readouts sit in the matte like timecode, and stay
          const matted = stageBus.matte > 0.5 && window.innerWidth >= 1024;
          if (!matted) {
            for (const el of under) {
              if (seen(el)) {
                next = true;
                break;
              }
            }
          }
          if (next === yielded) return;
          yielded = next;
          setYield(face, next);
        };
        const io = new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (e.isIntersecting) under.add(e.target);
              else under.delete(e.target);
            }
            check();
          },
          { rootMargin },
        );
        blocks.forEach((b) => io.observe(b));
        observers.push(io);
        // text can also fade in or out where it stands (no geometry change)
        checks.push(() => {
          if (under.size) check();
        });
      });
    };

    build();
    const poll = window.setInterval(() => checks.forEach((c) => c()), 400);
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(build, 200);
    };
    window.addEventListener("resize", onResize, { passive: true });
    ScrollTrigger.addEventListener("refresh", build);
    const faces = corners.map(([, face]) => face);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      ScrollTrigger.removeEventListener("refresh", build);
      observers.forEach((o) => o.disconnect());
      gsap.killTweensOf(faces);
    };
  }, []);

  const goTo = (i: number) => {
    let top = chapterSnapshot().tops[i];
    if (!Number.isFinite(top)) {
      const el = document.getElementById(HUD_SECTIONS[i].id);
      if (!el) return;
      top = el.getBoundingClientRect().top + window.scrollY;
    }
    const distance = Math.abs(top - window.scrollY) / Math.max(1, window.innerHeight);
    scrollToTarget(Math.max(0, top), { duration: Math.min(2.8, 1.1 + distance * 0.07) });
  };

  return (
    <div
      ref={root}
      className="pointer-events-none fixed inset-0 z-40 select-none"
      style={{ visibility: "hidden" }}
      data-about-hud=""
    >
      {/* ── edge rulers (desktop) ─────────────────────────────────────── */}
      <div ref={axes} aria-hidden="true" className="absolute inset-0 hidden lg:block">
        <div ref={axesDim} className="absolute inset-0">
          {TICKS.map((f) => (
            <span
              key={`y-${f}`}
              className={`absolute left-0 h-px ${isMajor(f) ? "w-2.5 bg-paper/30" : "w-1 bg-paper/12"}`}
              style={{ top: `${f * 100}%` }}
            />
          ))}
          {/* labels run along the axis (vertical) so they never reach the gutter's content edge */}
          {LABELLED.map((f) => (
            <span
              key={`yl-${f}`}
              className="mono-label tnum absolute left-3.5 -translate-y-1/2 text-dim [writing-mode:vertical-rl]"
              style={{ top: `${f * 100}%` }}
            >
              {formatAxis((0.5 - f) * 2)}
            </span>
          ))}
          {TICKS.map((f) => (
            <span
              key={`x-${f}`}
              className={`absolute bottom-0 w-px ${isMajor(f) ? "h-2.5 bg-paper/30" : "h-1 bg-paper/12"}`}
              style={{ left: `${f * 100}%` }}
            />
          ))}
        </div>
        <span ref={markX} className="absolute bottom-0 left-0 h-3.5 w-px bg-violet opacity-0" />
        <span ref={markY} className="absolute left-0 top-0 h-px w-3.5 bg-violet opacity-0" />
      </div>

      {/* ── chapter rail (≥1200) ────────────────────────────────────────
          Lives inside the right gutter (48px at 1440): line 16px from the
          edge, ticks pointing outward, the active label 20-36px from the
          edge, so chapter content that runs to its frame edge never touches
          it. Below 1280 the gutter is too narrow for the label: the ticks'
          hover labels and the CH readout carry the chapter name there; below
          1200 the whole rail gives way to the top progress bar. */}
      <nav
        ref={rail}
        aria-label="Chapters"
        data-hud-zone="right"
        className="absolute right-0 top-1/2 hidden h-[44vh] max-h-[32rem] min-h-[17rem] w-14 -translate-y-1/2 min-[75rem]:block"
      >
        <span aria-hidden="true" className="absolute inset-y-0 left-10 w-px bg-line" />
        <span
          ref={fill}
          aria-hidden="true"
          className="absolute inset-y-0 left-10 w-px origin-top bg-violet"
          style={{ transform: "scaleY(0)" }}
        />
        <ol>
          {HUD_SECTIONS.map((s, i) => (
            <li
              key={s.id}
              data-rail-item=""
              className="absolute left-0 h-0 w-full"
              style={{ top: `${(i / LAST) * 100}%` }}
            >
              <button
                type="button"
                aria-label={`${s.index} ${s.label}`}
                onClick={() => goTo(i)}
                className="group pointer-events-auto absolute left-4 top-0 h-7 w-10 -translate-y-1/2"
              >
                <span
                  data-tick=""
                  className="absolute left-6 top-1/2 h-px w-2.5 origin-left scale-x-50 bg-dim transition-[transform,background-color] duration-500 ease-glide group-hover:bg-fog data-[state=active]:scale-x-100 data-[state=active]:bg-paper data-[state=past]:bg-mute"
                />
                <span
                  aria-hidden="true"
                  className="mono-label pointer-events-none absolute right-[calc(100%+1.25rem)] top-1/2 -translate-y-1/2 whitespace-nowrap text-fog opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 group-aria-[current=true]:hidden"
                >
                  {s.index} {s.label}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <span
          ref={railLabel}
          aria-hidden="true"
          className="mono-label absolute left-5 top-0 hidden whitespace-nowrap text-mute [writing-mode:vertical-rl] xl:block"
        >
          {railText(0)}
        </span>
      </nav>

      {/* ── progress bar (below 1200, where the rail would crowd the
          content): a 2px line inside the header band ─────────────────── */}
      <div ref={barWrap} aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 min-[75rem]:hidden">
        <span
          ref={bar}
          className="block h-full w-full origin-left bg-violet"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      {/* bottom corners: handed over to Chapter 05's own strip at the very end.
          Each corner is a box (entrance) around a face (yields to page text).
          data-hud-zone="bottom": MathDrift's field never enters this band. */}
      <div ref={band} data-hud-band="" className="absolute inset-0">
        {/* ── process line (desktop) ────────────────────────────────────── */}
        <div
          ref={proc}
          aria-hidden="true"
          data-hud-zone="bottom"
          className="absolute bottom-6 left-[clamp(1rem,3.4vw,3rem)] hidden lg:block"
        >
          <div ref={procFace} className="mono-label flex items-center gap-2 normal-case text-dim">
            <span className="status-dot mr-1" />
            <span>pid 1</span>
            <span>·</span>
            <span className="text-mute">{site.handle}</span>
            <span>·</span>
            <span>running</span>
            <span>·</span>
            <span ref={clock} className="tnum text-mute">
              t+00:00:00
            </span>
          </div>
        </div>

        {/* ── coordinates + chapter (desktop) ───────────────────────────── */}
        <div
          ref={readout}
          aria-hidden="true"
          data-hud-zone="bottom"
          className="absolute bottom-6 right-[clamp(1rem,3.4vw,3rem)] hidden lg:block"
        >
          <div ref={readoutFace} className="mono-label flex items-center gap-3 normal-case text-dim">
            <span className="hidden items-center gap-3 pointer-fine:flex">
              <span>
                x{" "}
                <span ref={coordX} className="tnum text-mute">
                  +0.000
                </span>
              </span>
              <span>
                y{" "}
                <span ref={coordY} className="tnum text-mute">
                  +0.000
                </span>
              </span>
              <span>·</span>
            </span>
            <span>
              CH{" "}
              <span ref={chIndex} className="tnum text-paper">
                {HUD_SECTIONS[0].index}
              </span>{" "}
              / {CHAPTER_TOTAL}
            </span>
          </div>
        </div>

        {/* ── compact HUD (below 1024): chapter label ─────────────────────── */}
        <div
          ref={compact}
          aria-hidden="true"
          data-hud-zone="bottom"
          className="mono-label absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-[clamp(1rem,3.4vw,3rem)] flex md:bottom-6 lg:hidden"
        >
          {/* a solid tag: chapter content keeps scrolling under it on touch screens */}
          <span
            ref={compactInner}
            className="flex items-center gap-2 border border-line bg-void px-2.5 py-1.5 text-mute"
          >
            <span ref={compactIndex} className="tnum text-paper">
              {HUD_SECTIONS[0].index}
            </span>
            <span className="text-dim">/</span>
            <span ref={compactLabel}>{HUD_SECTIONS[0].label}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

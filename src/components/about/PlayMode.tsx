"use client";

/**
 * <PlayMode> — the documentary can play itself.
 *
 * "Play" (header, or the chapter index) hands the scroll to the page: it
 * travels from where the reader is to the end at a directed pace, a little
 * slower through the opening and the ending, with the letterbox closed for
 * the whole run (stageBus.cinema). Every scene on the page is already driven
 * by scroll position, so nothing else needs to know: the film simply runs.
 *
 * It can also be asked for in the address: /about?play=1 starts it once (the
 * landing page's terminal does this for `play`).
 *
 * The reader never loses control. Any intent to steer (wheel, touch, a key,
 * a click, Esc, the Pause button) stops it on the spot and gives the scroll
 * back; so does hiding the tab. It also stops by itself on the last frame.
 *
 * While playing, a small slate sits in the top bar of the letterbox: state,
 * a timecode (position mapped through the same pace table, so it is the same
 * whether you arrive by playing or by scrolling) and a real Pause button.
 *
 * No React state per frame: the tick writes the scroll position and the
 * timecode text directly. Not offered under reduced motion (it is, after all,
 * a page moving on its own).
 */
import { useEffect, useRef, useState } from "react";
import { gsap } from "@/lib/gsap";
import { getLenis } from "@/components/system/SmoothScroll";
import { HUD_SECTIONS } from "./hud/sections";
import { chapterSnapshot } from "./hud/tracker";
import { stageBus } from "./stage/stageBus";

/** The header and the index fire this; play toggles on it. detail: { from?: "start" } */
export const PLAY_EVENT = "about:play";
/** Fired on every change so controls elsewhere can show the state. detail: { playing } */
export const PLAY_STATE_EVENT = "about:play-state";

/**
 * Pace per stop, in viewport heights per second (opening … chapter 05). The
 * opening and the ending are given room; the record moves on.
 */
const PACE = [0.115, 0.16, 0.14, 0.16, 0.175, 0.125];
/** Seconds to reach full pace from a standstill. */
const RAMP = 1.6;
/** The opening's own title sequence gets this long before the page starts to move (ms since the page was seen). */
const INTRO_MS = 5400;

const fmt = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

type Span = { top: number; bottom: number; pace: number; t0: number };

export default function PlayMode() {
  const [playing, setPlaying] = useState(false);
  const clock = useRef<HTMLSpanElement>(null);
  const born = useRef(0);

  useEffect(() => {
    born.current = performance.now();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let on = false;
    let y = 0;
    let speed = 0; // 0..1 of the pace (ramp)
    let holdUntil = 0;
    let spans: Span[] = [];
    let total = 0;
    let lastClock = "";

    const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    /** Section spans in document px, with the running time at which each starts. */
    const measure = () => {
      const vh = Math.max(1, window.innerHeight);
      const end = maxScroll();
      const tops = chapterSnapshot().tops;
      spans = [];
      let t = 0;
      for (let i = 0; i < HUD_SECTIONS.length; i++) {
        const top = Math.min(end, Math.max(0, Number.isFinite(tops[i]) ? tops[i] : 0));
        const next = i + 1 < HUD_SECTIONS.length && Number.isFinite(tops[i + 1]) ? tops[i + 1] : end;
        const bottom = Math.min(end, Math.max(top, next));
        const pace = (PACE[i] ?? 0.15) * vh;
        spans.push({ top, bottom, pace, t0: t });
        t += (bottom - top) / pace;
      }
      total = t;
    };
    const spanAt = (pos: number) => {
      for (let i = spans.length - 1; i >= 0; i--) if (pos >= spans[i].top) return spans[i];
      return spans[0];
    };
    const timeAt = (pos: number) => {
      const s = spanAt(pos);
      return s ? s.t0 + (Math.min(pos, s.bottom) - s.top) / s.pace : 0;
    };

    const writeClock = () => {
      const el = clock.current;
      if (!el) return;
      const text = `${fmt(timeAt(y))} / ${fmt(total)}`;
      if (text !== lastClock) {
        lastClock = text;
        el.textContent = text;
      }
    };

    const stop = () => {
      if (!on) return;
      on = false;
      speed = 0;
      stageBus.cinema = 0;
      gsap.ticker.remove(tick);
      unlisten();
      setPlaying(false);
      window.dispatchEvent(new CustomEvent(PLAY_STATE_EVENT, { detail: { playing: false } }));
    };

    function tick(_time: number, deltaMs: number) {
      if (!on) return;
      const dt = Math.min(deltaMs, 64) / 1000;
      const end = maxScroll();
      if (performance.now() < holdUntil) return; // the opening is still playing its titles
      speed = Math.min(1, speed + dt / RAMP);
      const s = spanAt(y);
      // ease to a stop over the last third of a viewport
      const landing = Math.min(1, (end - y) / (window.innerHeight * 0.33) + 0.12);
      y = Math.min(end, y + (s ? s.pace : window.innerHeight * 0.15) * speed * speed * (3 - 2 * speed) * landing * dt);
      const lenis = getLenis();
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo(0, y);
      writeClock();
      if (y >= end - 0.5) stop();
    }

    /* any intent to steer gives the scroll back */
    const onWheel = () => stop();
    const onTouch = () => stop();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab" || e.key === "Shift" || e.key === "Meta" || e.key === "Control" || e.key === "Alt") return;
      stop();
    };
    const onPointer = (e: PointerEvent) => {
      // the Play / Pause controls toggle through their own click
      if (e.target instanceof Element && e.target.closest("[data-play-control]")) return;
      stop();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") stop();
    };
    const listen = () => {
      window.addEventListener("wheel", onWheel, { passive: true });
      window.addEventListener("touchstart", onTouch, { passive: true });
      window.addEventListener("keydown", onKey);
      window.addEventListener("pointerdown", onPointer);
      window.addEventListener("resize", measure);
      document.addEventListener("visibilitychange", onHidden);
    };
    function unlisten() {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("resize", measure);
      document.removeEventListener("visibilitychange", onHidden);
    }

    const start = (fromStart: boolean) => {
      if (on) return;
      measure();
      const end = maxScroll();
      if (end < 10) return;
      y = window.scrollY;
      // at (or near) the end, or when asked: play from the top
      if (fromStart || y > end - window.innerHeight * 0.5) {
        y = 0;
        const lenis = getLenis();
        if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
        else window.scrollTo(0, 0);
      }
      // from the very top, let the title sequence resolve before the page moves
      holdUntil = y < 8 ? born.current + INTRO_MS : 0;
      speed = 0;
      on = true;
      stageBus.cinema = 1;
      listen();
      gsap.ticker.add(tick);
      setPlaying(true);
      window.dispatchEvent(new CustomEvent(PLAY_STATE_EVENT, { detail: { playing: true } }));
      window.requestAnimationFrame(writeClock);
    };

    const toggle = (e: Event) => {
      if (on) stop();
      else start((e as CustomEvent<{ from?: string }>).detail?.from === "start");
    };
    window.addEventListener(PLAY_EVENT, toggle);

    // arriving with ?play=1 (the landing terminal's `play`): play from the top,
    // once; the address loses the flag so a reload does not replay it
    // (the flag is removed only when play actually starts: an effect that is
    // mounted twice, as in development, must find it the second time too)
    let autoTimer = 0;
    const params = new URLSearchParams(window.location.search);
    if (params.get("play")) {
      autoTimer = window.setTimeout(() => {
        params.delete("play");
        const qs = params.toString();
        window.history.replaceState(window.history.state, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
        start(true);
      }, 600);
    }

    return () => {
      window.clearTimeout(autoTimer);
      window.removeEventListener(PLAY_EVENT, toggle);
      stop();
      stageBus.cinema = 0;
    };
  }, []);

  return (
    <div
      aria-hidden={!playing}
      inert={!playing}
      data-open={playing ? "" : undefined}
      className="pointer-events-none invisible fixed inset-x-0 top-0 z-[46] flex justify-center opacity-0 [transition:opacity_0.4s_var(--ease-swift),visibility_0s_linear_0.4s] data-[open]:visible data-[open]:opacity-100 data-[open]:[transition:opacity_0.4s_var(--ease-swift),visibility_0s]"
    >
      <div className="mono-label mt-[max(0.55rem,calc(clamp(3rem,8.5vh,6rem)/2-1.375rem))] flex h-11 items-center gap-4 text-mute">
        <span className="flex items-center gap-2 text-paper">
          <span className="status-dot" aria-hidden="true" />
          Playing
        </span>
        <span ref={clock} className="tnum" aria-hidden="true">
          00:00 / 00:00
        </span>
        <button
          type="button"
          data-play-control=""
          onClick={() => window.dispatchEvent(new CustomEvent(PLAY_EVENT))}
          className="pointer-events-auto -mx-2 inline-flex h-11 items-center gap-2 px-2 text-paper transition-colors duration-300 hover:text-violet-hi"
        >
          <span aria-hidden="true" className="flex gap-[3px]">
            <span className="block h-2.5 w-[2px] bg-current" />
            <span className="block h-2.5 w-[2px] bg-current" />
          </span>
          Pause
        </button>
        <span className="hidden text-dim md:inline">or scroll</span>
      </div>
    </div>
  );
}

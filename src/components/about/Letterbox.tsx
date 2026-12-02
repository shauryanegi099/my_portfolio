"use client";

/**
 * <Letterbox> — the cinema matte of /about.
 *
 * Two bars that close from the top and bottom edges for the three moments the
 * page is most a film, and are otherwise out of the way:
 *   the opening    closed on arrival, opening as the first scroll begins
 *   the climax     closes while the Lazybull insight holds
 *   the ending     closes when the finale boots and stays closed to the end
 * and for the whole run while the page plays itself (stageBus.cinema).
 *
 * Chapters do not animate it. They set a target, `stageBus.matte` (0 open ..
 * 1 closed), and the bars ease toward it on the shared GSAP ticker, writing a
 * transform only while they are actually moving.
 *
 * The bars sit above the chapters and below the HUD and header, so the HUD's
 * process line and readout end up inside the bars, the way timecode sits in
 * the matte of a monitor.
 *
 * Desktop only (≥1024px): on a portrait phone a letterbox takes space the
 * story needs. Decorative (aria-hidden). Reduced motion: no easing, the bars
 * simply are or are not there.
 */
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { stageBus } from "./stage/stageBus";

/** Bar height: 8.5vh, clamped. Chapters that compose a closed frame rely on this. */
export const MATTE_HEIGHT = "clamp(3rem, 8.5vh, 6rem)";

export default function Letterbox() {
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const a = top.current;
    const b = bottom.current;
    if (!a || !b) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wide = window.matchMedia("(min-width: 1024px)");
    let cur = -1;

    const write = (v: number) => {
      cur = v;
      const off = (1 - v) * 101;
      a.style.transform = `translate3d(0, ${-off}%, 0)`;
      b.style.transform = `translate3d(0, ${off}%, 0)`;
      const vis = v > 0.002 ? "visible" : "hidden";
      a.style.visibility = vis;
      b.style.visibility = vis;
    };

    const tick = (_time: number, deltaMs: number) => {
      // a chapter's film moment, or the whole run while the page plays itself
      const target = wide.matches ? Math.min(1, Math.max(0, stageBus.matte, stageBus.cinema)) : 0;
      if (cur < 0 || reduce.matches) {
        if (target !== cur) write(target);
        return;
      }
      const d = target - cur;
      if (Math.abs(d) < 0.0015) {
        if (d !== 0) write(target);
        return;
      }
      // close decisively, open a little slower
      const lambda = d > 0 ? 5.5 : 3.6;
      write(cur + d * (1 - Math.exp((-lambda * Math.min(deltaMs, 64)) / 1000)));
    };

    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      stageBus.matte = 0;
      stageBus.cinema = 0;
    };
  });

  const bar = "fixed inset-x-0 z-30 bg-void will-change-transform";
  return (
    <div aria-hidden="true" className="pointer-events-none hidden lg:block">
      <div
        ref={top}
        className={`${bar} top-0 border-b border-line`}
        style={{ height: MATTE_HEIGHT, visibility: "hidden", transform: "translate3d(0, -101%, 0)" }}
      />
      <div
        ref={bottom}
        className={`${bar} bottom-0 border-t border-line`}
        style={{ height: MATTE_HEIGHT, visibility: "hidden", transform: "translate3d(0, 101%, 0)" }}
      />
    </div>
  );
}

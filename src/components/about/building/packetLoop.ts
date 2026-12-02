"use client";

/**
 * The packets that keep FIG. 3.3 running: a paper packet carries market data
 * into Strategy, then a violet packet circulates Strategy -> Backtesting ->
 * Simulation -> AI-driven systems -> Learning and back to Strategy along the
 * feedback edge. Each module flashes violet as the packet arrives.
 *
 * Returns a PAUSED repeating timeline (MotionPath). The caller plays it only
 * while the diagram is visible and pauses it otherwise.
 */
import { gsap } from "@/lib/gsap";

export function createPacketLoop(root: Element, onCycle?: () => void): gsap.core.Timeline | null {
  const q = <T extends Element = SVGElement>(sel: string) => root.querySelector<T>(sel);
  const rails = [0, 1, 2, 3, 4].map((i) => q<SVGPathElement>(`[data-sd-rail="${i}"]`));
  const fb = q<SVGPathElement>('[data-sd-rail="fb"]');
  const pIn = q('[data-sd-packet="in"]');
  const pLoop = q('[data-sd-packet="loop"]');
  if (!fb || !pIn || !pLoop || rails.some((r) => !r)) return null;

  const tl = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 0.7, onRepeat: onCycle });

  const flash = (i: number, at: number) => {
    const el = q(`[data-sd-flash="${i}"]`);
    if (!el) return;
    tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.08, ease: "none" }, at);
    tl.fromTo(el, { opacity: 1 }, { opacity: 0, duration: 1.1, ease: "power2.out", immediateRender: false }, at + 0.08);
  };

  const travel = (packet: Element, rail: SVGPathElement, at: number, dur: number) => {
    tl.fromTo(packet, { opacity: 0 }, { opacity: 1, duration: 0.14, ease: "none" }, at);
    tl.to(
      packet,
      {
        motionPath: { path: rail, align: rail, alignOrigin: [0.5, 0.5] },
        duration: dur,
        ease: "power1.inOut",
        immediateRender: true,
      },
      at,
    );
    tl.fromTo(packet, { opacity: 1 }, { opacity: 0, duration: 0.14, ease: "none", immediateRender: false }, at + dur - 0.14);
    return at + dur;
  };

  let t = 0;
  flash(0, t);
  t = travel(pIn, rails[0]!, t + 0.1, 1.15);
  flash(1, t);
  for (let i = 1; i < 5; i++) {
    t = travel(pLoop, rails[i]!, t + 0.12, 0.95);
    flash(i + 1, t);
  }
  t = travel(pLoop, fb, t + 0.15, 1.9);
  flash(1, t);

  return tl;
}

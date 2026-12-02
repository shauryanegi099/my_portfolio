"use client";

/**
 * THE CLOCK.
 * Lenis smooths the native window scroll; GSAP's ticker drives Lenis (one RAF
 * for everything); ScrollTrigger updates on every Lenis scroll event.
 *
 * - Reduced motion: Lenis never starts, native scroll, ScrollTrigger still works.
 * - Touch: Lenis leaves touch scrolling native (syncTouch: false).
 * - Route change: jump to top + ScrollTrigger.refresh() after the new page mounts.
 *
 * Use `useLenis()` to get the instance (null under reduced motion / SSR).
 * Use `getLenis()` from imperative code, `scrollToTarget()` for anchors.
 */
import Lenis from "lenis";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { gsap, ScrollTrigger } from "@/lib/gsap";

/* ---------- tiny external store for the Lenis singleton ---------- */
let lenisSingleton: Lenis | null = null;
const listeners = new Set<() => void>();

function setLenisSingleton(next: Lenis | null) {
  lenisSingleton = next;
  listeners.forEach((fn) => fn());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** React access to the Lenis instance (null when smooth scroll is off). */
export function useLenis(): Lenis | null {
  return useSyncExternalStore(
    subscribe,
    () => lenisSingleton,
    () => null,
  );
}

/** Imperative access for non-React code (canvases, GSAP callbacks). */
export function getLenis(): Lenis | null {
  return lenisSingleton;
}

/**
 * Scroll to a selector / element / y-position. Uses Lenis when present,
 * native smooth scroll otherwise (instant under reduced motion).
 */
export function scrollToTarget(
  target: string | HTMLElement | number,
  opts: { offset?: number; immediate?: boolean; duration?: number } = {},
) {
  const { offset = 0, immediate = false, duration = 1.4 } = opts;
  const lenis = lenisSingleton;
  if (lenis) {
    lenis.scrollTo(target, {
      offset,
      immediate,
      duration,
      easing: (t: number) => 1 - Math.pow(1 - t, 4),
    });
    return;
  }
  let y = 0;
  if (typeof target === "number") y = target;
  else {
    const el = typeof target === "string" ? document.querySelector(target) : target;
    if (!el) return;
    y = (el as HTMLElement).getBoundingClientRect().top + window.scrollY;
  }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: y + offset, behavior: immediate || reduce ? "auto" : "smooth" });
}

export default function SmoothScroll({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const lenis = useLenis();

  // Boot Lenis once for the app lifetime.
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      ScrollTrigger.refresh();
      return;
    }

    const instance = new Lenis({
      lerp: 0.085, // heavier than default: long, luxurious settle
      smoothWheel: true,
      syncTouch: false, // keep touch scrolling native
      wheelMultiplier: 0.95,
      autoRaf: false,
      stopInertiaOnNavigate: true,
    });

    instance.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => instance.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    setLenisSingleton(instance);

    // Fonts shift layout after first paint; re-measure triggers once they land.
    document.fonts?.ready.then(() => ScrollTrigger.refresh());

    return () => {
      instance.off("scroll", ScrollTrigger.update);
      gsap.ticker.remove(tick);
      instance.destroy();
      setLenisSingleton(null);
    };
  }, []);

  // On route change: reset scroll and re-measure every trigger.
  useEffect(() => {
    if (lenis) {
      lenis.scrollTo(0, { immediate: true, force: true });
      lenis.resize();
    } else {
      window.scrollTo(0, 0);
    }
    // Components create triggers in effect order (children first), which is not
    // always DOM order. Sort by refreshPriority then start, then re-measure, so
    // pin spacing above a trigger is always accounted for.
    const remeasure = () => {
      ScrollTrigger.sort();
      ScrollTrigger.refresh();
    };
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(remeasure);
    });
    // Late refresh for lazy canvases / images that change heights.
    const late = window.setTimeout(remeasure, 900);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(late);
    };
  }, [pathname, lenis]);

  return <>{children}</>;
}

"use client";

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";

/** useLayoutEffect on the client, useEffect on the server (no SSR warning). */
export const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

// Stable subscribe functions per query (useSyncExternalStore re-subscribes
// whenever the subscribe identity changes, so cache them).
const subscribers = new Map<string, (cb: () => void) => () => void>();
function subscribeMedia(query: string) {
  let fn = subscribers.get(query);
  if (!fn) {
    fn = (cb: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    };
    subscribers.set(query, fn);
  }
  return fn;
}

/**
 * Subscribe to a media query. Returns `serverFallback` during SSR and the
 * first client render (hydration-safe), then the live value.
 */
export function useMediaQuery(query: string, serverFallback = false): boolean {
  return useSyncExternalStore(
    subscribeMedia(query),
    () => window.matchMedia(query).matches,
    () => serverFallback,
  );
}

/** true when the user asked the OS to reduce motion. */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)", false);
}

/** true on devices with a precise hovering pointer (mouse / trackpad). */
export function useFinePointer(): boolean {
  return useMediaQuery("(hover: hover) and (pointer: fine)", false);
}

/** true at >= 1024px (the "full cinematic" breakpoint, Tailwind `lg`). */
export function useIsDesktop(): boolean {
  return useMediaQuery("(min-width: 1024px)", true);
}

/** true below 768px (phones, Tailwind < `md`). */
export function useIsPhone(): boolean {
  return useMediaQuery("(max-width: 767.98px)", false);
}

const noopSubscribe = () => () => {};

/**
 * Hydration flag for things seeded by Math.random / Date / window.
 * false on the server and during hydration, true afterwards.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** Non-hook helpers for imperative code (GSAP/canvas setup). Client only. */
export const env = {
  reducedMotion: () =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  finePointer: () =>
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches,
  isDesktop: () =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches,
  isPhone: () =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767.98px)").matches,
  /** Coarse device capability tier used to scale particle counts etc. */
  tier: (): "high" | "mid" | "low" => {
    if (typeof window === "undefined") return "mid";
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const phone = window.matchMedia("(max-width: 767.98px)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (phone || mem <= 2 || cores <= 2) return "low";
    if (coarse || mem <= 4 || cores <= 4) return "mid";
    return "high";
  },
};

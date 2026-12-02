"use client";

/**
 * <Counter to={1600} /> — counts up once when scrolled into view, on the shared
 * GSAP clock. Tabular figures so the width never jitters. Reduced motion: final
 * value immediately. The real value is always in the DOM for SSR / a11y.
 */
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";

export default function Counter({
  to,
  from = 0,
  duration = 2.2,
  className,
  start = "top 85%",
  format = (n: number) => Math.round(n).toString(),
}: {
  to: number;
  from?: number;
  duration?: number;
  className?: string;
  start?: string;
  format?: (n: number) => string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const state = { v: from };
      el.textContent = format(from);
      gsap.to(state, {
        v: to,
        duration,
        ease: "expo.out",
        scrollTrigger: { trigger: el, start, once: true },
        onUpdate: () => {
          el.textContent = format(state.v);
        },
      });
    },
    { scope: ref },
  );

  return (
    <span ref={ref} className={`tnum ${className ?? ""}`}>
      {format(to)}
    </span>
  );
}

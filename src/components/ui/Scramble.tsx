"use client";

/**
 * <Scramble> — a mono label that "decodes" into place (GSAP ScrambleText).
 * Use for short system labels only (< ~40 chars). Never on body copy.
 *
 *   <Scramble className="mono-label text-mute">Chapter 02 / The way I think</Scramble>
 *
 * trigger: "view" (default, once) | "mount" | "hover" (re-scrambles on hover)
 */
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>_-+*";

export default function Scramble({
  children,
  className,
  trigger = "view",
  delay = 0,
  duration = 1.1,
  as: Tag = "span",
}: {
  children: string;
  className?: string;
  trigger?: "view" | "mount" | "hover";
  delay?: number;
  duration?: number;
  as?: "span" | "p" | "div";
}) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    (_ctx, contextSafe) => {
      const el = ref.current;
      if (!el) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const text = children;
      const run = () =>
        gsap.to(el, {
          duration,
          delay: trigger === "hover" ? 0 : delay,
          ease: "none",
          scrambleText: { text, chars: CHARS, speed: 0.55, revealDelay: 0.15 },
          overwrite: true,
        });

      if (trigger === "mount") {
        el.textContent = "";
        run();
      } else if (trigger === "view") {
        el.style.visibility = "hidden";
        gsap.timeline({
          scrollTrigger: {
            trigger: el,
            start: "top 92%",
            once: true,
            onEnter: () => {
              el.style.visibility = "visible";
              el.textContent = "";
              run();
            },
          },
        });
      } else if (trigger === "hover" && contextSafe) {
        const onEnter = contextSafe(() => run());
        el.addEventListener("pointerenter", onEnter);
        return () => el.removeEventListener("pointerenter", onEnter);
      }
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref as never} className={className}>
      {children}
    </Tag>
  );
}

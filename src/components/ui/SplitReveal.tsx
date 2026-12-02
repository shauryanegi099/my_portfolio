"use client";

/**
 * <SplitReveal> — kinetic typography on the shared clock (GSAP SplitText).
 *
 *   <SplitReveal as="h2" className="text-display" type="lines" variant="rise">
 *     Everything is a graph.
 *   </SplitReveal>
 *
 * variants
 *   rise  — masked lines/words/chars rise from below (yPercent 110 → 0). Default.
 *   blur  — words resolve out of a blur with a short rise (cinematic; use on
 *           statements, not on long paragraphs).
 *   fade  — opacity-only stagger (quiet; good for body copy).
 *
 * trigger
 *   view  — plays once when the element enters the viewport (default)
 *   mount — plays on mount after `delay` (hero / opening scenes)
 *   manual— splits and parks in the hidden state; call `ref.current.play()`
 *           via the `onReady` callback to choreograph from a parent timeline.
 *
 * Reduced motion: no split, text simply visible.
 * Re-splits automatically on resize / font load (autoSplit), keeping progress.
 *
 * FOUC guard: elements carry data-reveal and stay visibility:hidden (CSS in
 * layout) until split; a 2.5s CSS failsafe reveals them if JS never runs.
 */
import { useRef, type ElementType, type ReactNode } from "react";
import { gsap, SplitText, useGSAP } from "@/lib/gsap";

type Variant = "rise" | "blur" | "fade";
type SplitType = "lines" | "words" | "chars";

export type SplitRevealHandle = {
  play: () => gsap.core.Animation | null;
  timeline: () => gsap.core.Animation | null;
};

type Props = {
  as?: ElementType;
  children: ReactNode;
  className?: string;
  type?: SplitType;
  variant?: Variant;
  trigger?: "view" | "mount" | "manual";
  delay?: number;
  duration?: number;
  stagger?: number;
  /** ScrollTrigger start (trigger="view"). Default "top 88%". */
  start?: string;
  id?: string;
  /** manual trigger: receive a handle once the text is split */
  onReady?: (handle: SplitRevealHandle) => void;
};

/**
 * SplitText masks clip with `overflow: clip` at the line box. With the tight
 * display leading used here (0.9–1.0), descenders (g, y, p, comma tails) hang
 * below the line box and get cut. Extend each mask's clip box downwards and
 * cancel it with a negative margin so layout is unchanged.
 */
export function openMasks(self: SplitText, depth = "0.2em") {
  for (const m of self.masks as HTMLElement[]) {
    m.style.paddingBottom = depth;
    m.style.marginBottom = `-${depth}`;
  }
}

export default function SplitReveal({
  as: Tag = "div",
  children,
  className,
  type = "lines",
  variant = "rise",
  trigger = "view",
  delay = 0,
  duration,
  stagger,
  start = "top 88%",
  id,
  onReady,
}: Props) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        el.setAttribute("data-revealed", "");
        return;
      }

      const splitTypes = type === "lines" ? "lines" : type === "words" ? "lines,words" : "lines,words,chars";
      let anim: gsap.core.Animation | null = null;

      const build = (self: SplitText) => {
        openMasks(self);
        const targets = self[type] as Element[];
        const vars: gsap.TweenVars = {
          duration: duration ?? (variant === "blur" ? 1.4 : variant === "fade" ? 1 : 1.15),
          stagger: stagger ?? (type === "chars" ? 0.018 : type === "words" ? 0.045 : 0.09),
          ease: "glide",
          delay: trigger === "mount" ? delay : 0,
          paused: trigger === "manual",
        };
        if (variant === "rise") {
          // 130%: clears the mask's extended (descender) clip box at the start.
          Object.assign(vars, { yPercent: 130, rotate: type === "lines" ? 1.5 : 0 });
        } else if (variant === "blur") {
          Object.assign(vars, { opacity: 0, filter: "blur(14px)", y: 18 });
        } else {
          Object.assign(vars, { opacity: 0 });
        }
        if (trigger === "view") {
          vars.scrollTrigger = { trigger: el, start, once: true };
          if (delay) vars.delay = delay;
        }
        anim = gsap.from(targets, vars);
        el.setAttribute("data-revealed", "");
        return anim;
      };

      SplitText.create(el, {
        type: splitTypes,
        mask: variant === "rise" ? type : undefined,
        autoSplit: true,
        aria: "auto",
        onSplit: build,
      });

      if (trigger === "manual") {
        onReady?.({
          play: () => (anim ? anim.play() : null),
          timeline: () => anim,
        });
      }
    },
    { scope: ref, dependencies: [] },
  );

  return (
    <Tag ref={ref} id={id} className={className} data-reveal="">
      {children}
    </Tag>
  );
}

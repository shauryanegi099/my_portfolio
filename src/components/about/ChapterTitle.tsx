"use client";

/**
 * <ChapterTitle> — the slate that opens every /about chapter, and the way IN
 * to it. The page's one spatial idea is that the camera keeps going down a
 * layer; this is where it happens.
 *
 *   CHAPTER 02 ──────────── THE WAY I THINK        (mono; the index counts up)
 *   I don't just want to                           (h2: lines rise out of
 *   use things. I want to            ╭──╮ ╭──╮      masks while unblurring)
 *   understand them.                 │  │  ╭╯      a giant outlined numeral,
 *                                    ╰──╯ ╰──       echoed into depth behind it
 *
 * Enter (once, on view): the numeral arrives from depth, far echoes first;
 *   the title's lines rise; the rule draws; the index counts from 00.
 * Fly-through (desktop, scrubbed while the slate is sticky for ~70vh): the
 *   camera goes through the zero of the numeral. Every layer scales about the
 *   same vanishing point: the echoes rush past, the title's lines come toward
 *   the lens and pass one after another, the label and lead go first. The
 *   film behind lunges with it (stageBus.warp). Nothing is left on screen when
 *   the slate releases, so the chapter begins on a clean frame.
 * Below 1024px: no sticky hold. The slate scrolls; the numeral eases forward
 *   as it leaves and the card drifts out.
 * Reduced motion: static, fully visible, the numeral drawn once.
 *
 * Children render under the title (a lead paragraph) and leave with it.
 */
import { useRef, type ReactNode } from "react";
import { gsap, SplitText, useGSAP } from "@/lib/gsap";
import { openMasks } from "@/components/ui/SplitReveal";
import type { ChapterMeta } from "@/content/story";
import { stageBus } from "./stage/stageBus";
import { createNumeral } from "./slate/numeral";

/**
 * From here up the slate holds (sticky) for the fly-through. Its length is the
 * root's min-h-[170svh] minus the frame's 100svh. (Real height, not padding: a
 * sticky box can only travel inside its parent's content box.)
 */
const DESKTOP = "(min-width: 1024px)";

export default function ChapterTitle({
  chapter,
  children,
  className = "",
}: {
  chapter: ChapterMeta;
  children?: ReactNode;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const labelRow = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const indexRef = useRef<HTMLSpanElement>(null);
  const ruleRef = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const host = frame.current;
      const cv = canvas.current;
      const title = titleRef.current;
      const section = root.current;
      if (!host || !cv || !title || !section) return;

      const numeral = createNumeral(cv, host, chapter.index);
      const ro = new ResizeObserver(() => numeral.resize());
      ro.observe(host);

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        title.setAttribute("data-revealed", "");
        numeral.draw(1, 0);
        return () => {
          ro.disconnect();
          numeral.dispose();
        };
      }

      // two drivers, one drawing: time (enter) and scroll (fly)
      const state = { enter: 0, fly: 0 };
      const render = () => numeral.draw(state.enter, state.fly);

      /* ---------------------------------------------------------------- */
      /* ENTER (time-based, once)                                          */
      /* ---------------------------------------------------------------- */
      gsap.to(state, {
        enter: 1,
        duration: 2.8,
        ease: "power2.out",
        onUpdate: render,
        scrollTrigger: { trigger: section, start: "top 78%", once: true },
      });

      const idx = indexRef.current;
      if (idx) {
        const target = parseInt(chapter.index, 10);
        const counter = { v: 0 };
        gsap.to(counter, {
          v: target,
          duration: 1.2,
          ease: "power2.out",
          scrollTrigger: { trigger: section, start: "top 85%", once: true },
          onUpdate: () => {
            idx.textContent = String(Math.round(counter.v)).padStart(2, "0");
          },
        });
      }
      gsap.from(ruleRef.current, {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 1.8,
        ease: "glide",
        scrollTrigger: { trigger: section, start: "top 85%", once: true },
      });

      /* ---------------------------------------------------------------- */
      /* FLY-THROUGH (scroll-scrubbed). Rebuilt whenever the title's lines  */
      /* are re-split or the breakpoint changes.                            */
      /* ---------------------------------------------------------------- */
      let masks: HTMLElement[] = [];
      let fly: gsap.core.Timeline | null = null;

      // every layer scales about the numeral's vanishing point
      const setOrigins = () => {
        // rects include an element's current scale: only measure at rest
        if (fly && fly.progress() > 0.001) return;
        const o = numeral.origin();
        const hr = host.getBoundingClientRect();
        for (const el of [...masks, labelRow.current, body.current]) {
          if (!el) continue;
          const r = el.getBoundingClientRect();
          gsap.set(el, { transformOrigin: `${o.x - (r.left - hr.left)}px ${o.y - (r.top - hr.top)}px` });
        }
      };

      const killFly = () => {
        fly?.scrollTrigger?.kill();
        fly?.kill();
        fly = null;
        stageBus.warp = 0;
      };

      const buildFly = () => {
        killFly();
        state.fly = 0;
        const desktop = window.matchMedia(DESKTOP).matches;
        const targets = [...masks, labelRow.current, body.current].filter(Boolean);
        gsap.set(targets, { clearProps: "transform,opacity,filter,transformOrigin" });
        gsap.set(card.current, { clearProps: "transform,opacity,filter" });

        if (desktop) {
          setOrigins();
          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: section,
              start: "top top",
              end: "bottom bottom",
              scrub: 0.7,
              invalidateOnRefresh: true,
              onRefresh: setOrigins,
            },
            onUpdate: () => {
              const p = tl.progress();
              // the film lunges through the middle of the move and has settled by its end
              const b = Math.sin(Math.PI * Math.min(1, Math.max(0, (p - 0.08) / 0.84)));
              stageBus.warp = b * b;
              render();
            },
          });
          // a short hold, then: label and lead first (they are furthest back) …
          tl.to(state, { fly: 1, duration: 0.9, ease: "power1.in" }, 0.1)
            .to(labelRow.current, { opacity: 0, scale: 1.12, duration: 0.2, ease: "power1.in" }, 0.1)
            .to(body.current, { opacity: 0, scale: 1.22, filter: "blur(6px)", duration: 0.3, ease: "power1.in" }, 0.12);
          // … then the title's lines come toward the lens and pass, one after another
          masks.forEach((m, i) => {
            const at = 0.16 + i * 0.09;
            tl.to(m, { scale: 2.5, duration: 0.5, ease: "power2.in" }, at)
              .to(m, { opacity: 0, filter: "blur(14px)", duration: 0.34, ease: "power1.in" }, at + 0.14);
          });
          tl.to({}, { duration: 0.02 }, 0.98);
          fly = tl;
        } else {
          // no hold: the slate scrolls away; the numeral eases forward as it goes
          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { trigger: section, start: "bottom 72%", end: "bottom 4%", scrub: 0.6 },
            onUpdate: () => {
              const p = tl.progress();
              stageBus.warp = 0.45 * Math.sin(Math.PI * p);
              render();
            },
          });
          tl.to(state, { fly: 0.42, duration: 1, ease: "power1.in" }, 0).to(
            card.current,
            { yPercent: -14, scale: 1.05, opacity: 0, filter: "blur(8px)", duration: 1 },
            0,
          );
          fly = tl;
        }
      };

      SplitText.create(title, {
        type: "lines,words",
        mask: "lines",
        autoSplit: true,
        onSplit(self) {
          openMasks(self);
          masks = self.masks as HTMLElement[];
          title.setAttribute("data-revealed", "");
          buildFly();
          // ENTER: lines rise out of their masks and unblur
          return gsap.from(self.lines, {
            yPercent: 132,
            filter: "blur(10px)",
            duration: 1.5,
            stagger: 0.12,
            ease: "glide",
            scrollTrigger: { trigger: title, start: "top 82%", once: true },
          });
        },
      });

      const mq = window.matchMedia(DESKTOP);
      const onBreakpoint = () => buildFly();
      mq.addEventListener("change", onBreakpoint);

      return () => {
        mq.removeEventListener("change", onBreakpoint);
        ro.disconnect();
        killFly();
        numeral.dispose();
      };
    },
    { scope: root },
  );

  return (
    <div ref={root} data-slate={chapter.index} className={`relative motion-safe:lg:min-h-[170svh] ${className}`}>
      <div
        ref={frame}
        className="gutter relative flex min-h-[100svh] items-center overflow-clip motion-safe:lg:sticky motion-safe:lg:top-0"
      >
        <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
        <div ref={card} className="frame relative">
          <div ref={labelRow} className="mb-8 flex items-center gap-4 text-mute md:mb-12">
            <span className="mono-label text-paper">
              Chapter <span ref={indexRef} className="tnum">{chapter.index}</span>
            </span>
            <span ref={ruleRef} aria-hidden="true" className="h-px w-16 bg-line-strong md:w-40" />
            <span className="mono-label">{chapter.label}</span>
          </div>
          <h2
            ref={titleRef}
            data-reveal=""
            className="max-w-[18ch] text-display font-medium text-balance-safe"
          >
            {chapter.title}
          </h2>
          {children && (
            <div ref={body} className="mt-10 md:mt-14">
              {children}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

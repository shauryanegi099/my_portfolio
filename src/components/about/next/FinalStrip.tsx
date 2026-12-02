"use client";

/**
 * THE LAST FRAME. The page ends on the process table of the system that is
 * still running (`ps`, one row) and the way back, and nothing else:
 *
 *   ────────────────────────────────────────────────────────────────────────
 *   PID   USER           STARTED   STATUS      SESSION UPTIME
 *   1     shaurya.negi   Class 6   ● running   00:04:12      ← Back to the interface
 *
 * The footer is a full viewport tall with the strip anchored to its bottom,
 * so at the very end of the scroll the frame holds only this: the credits
 * have rolled out of the top, the network keeps expanding behind, the strip
 * sits just above the closed letterbox (its bar height comes from Letterbox).
 * (The colophon that used to close the page is now the credits roll.)
 *
 * The session uptime is written straight to the DOM once a second, only while
 * the strip is near the viewport. Nothing here animates except the hairline
 * drawing once: the film ends on stillness.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { TransitionLink } from "@/components/system/PageTransition";
import { site } from "@/content/site";
import { hero } from "@/content/landing";
import { next } from "@/content/story";
import { MATTE_HEIGHT } from "../Letterbox";

/** "Class 6": when this process started (the landing page's "Since" fact). */
const SINCE = hero.facts.find((f) => f.key === "Since")?.value;

function hms(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const parts = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  return parts.map((v) => String(v).padStart(2, "0")).join(":");
}

function Cell({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <dt className="mono-label text-mute">{label}</dt>
      <dd className="mono-text flex items-center gap-2 whitespace-nowrap text-fog">{children}</dd>
    </div>
  );
}

export default function FinalStrip() {
  const root = useRef<HTMLElement>(null);
  const uptimeRef = useRef<HTMLSpanElement>(null);

  // session uptime: time since this document loaded, 1 Hz, paused offscreen
  useEffect(() => {
    const el = uptimeRef.current;
    const host = root.current;
    if (!el || !host) return;
    let id = 0;
    const write = () => {
      el.textContent = hms(performance.now());
    };
    const start = () => {
      if (id) return;
      write();
      id = window.setInterval(write, 1000);
    };
    const stop = () => {
      if (!id) return;
      window.clearInterval(id);
      id = 0;
    };
    const io = new IntersectionObserver((entries) => (entries[0]?.isIntersecting ? start() : stop()), {
      rootMargin: "50% 0px",
    });
    io.observe(host);
    write();
    return () => {
      io.disconnect();
      stop();
    };
  }, []);

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rule = root.current?.querySelector("[data-strip-rule]");
      if (!rule) return;
      gsap.from(rule, {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 1.8,
        ease: "glide",
        // as it clears the bottom of the frame (the matte covers the last 8.5%)
        scrollTrigger: { trigger: rule, start: "top 90%", once: true },
      });
    },
    { scope: root },
  );

  return (
    <footer
      ref={root}
      data-next-strip=""
      // a full (largest) viewport: the last scroll position shows this and only this
      className="gutter relative flex min-h-[100lvh] flex-col justify-end pb-[calc(env(safe-area-inset-bottom)+2.5rem)] md:pb-14 lg:pb-[calc(var(--matte)+4.5vh)]"
      style={{ "--matte": MATTE_HEIGHT } as CSSProperties}
    >
      <div className="frame">
        <span data-strip-rule="" aria-hidden="true" className="block h-px bg-line-strong" />
        <div className="flex flex-col gap-y-9 pt-7 md:pt-8 lg:flex-row lg:items-end lg:justify-between lg:gap-x-10">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:flex lg:gap-x-12">
            <Cell label="PID">
              <span className="text-paper">1</span>
            </Cell>
            <Cell label="User">{site.handle}</Cell>
            {SINCE ? <Cell label="Started">{SINCE}</Cell> : null}
            <Cell label="Status">
              <span className="status-dot" aria-hidden="true" />
              <span className="text-paper">running</span>
            </Cell>
            <Cell label="Session uptime">
              <span ref={uptimeRef} className="tnum text-paper">
                00:00:00
              </span>
            </Cell>
          </dl>

          <TransitionLink
            href="/"
            // scroll margin: keyboard focus must never land under the closed letterbox
            className="group -my-3 inline-flex min-h-[44px] scroll-my-[13vh] items-center gap-3 self-start text-lead text-paper lg:self-auto"
          >
            <span
              aria-hidden="true"
              className="inline-block text-mute transition-[transform,color] duration-500 ease-glide group-hover:-translate-x-1.5 group-hover:text-violet-hi group-focus-visible:-translate-x-1.5"
            >
              ←
            </span>
            <span className="relative">
              {next.back}
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-paper transition-transform duration-500 ease-glide group-hover:scale-x-100 group-focus-visible:scale-x-100"
              />
            </span>
          </TransitionLink>
        </div>
      </div>
    </footer>
  );
}

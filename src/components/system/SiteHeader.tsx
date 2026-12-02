"use client";

/**
 * SiteHeader — global, fixed, 64px, both routes (mounted once in the root
 * layout; adapts to the route via usePathname).
 *
 *   /        Shaurya Negi        01 Stack  02 Work  03 Record      ● Building Lazybull   About ↗
 *            (nav smooth-scrolls; the section in view is marked; ink/80 after 40px)
 *   /about   Shaurya Negi                                                        ← Interface
 *            (minimal, mix-blend-difference so it reads over the film)
 *
 * Hides on scroll down, returns on scroll up / keyboard focus / pointer near the
 * top edge. All motion is GSAP on the element: no React state per scroll.
 * Reduced motion: same hide/show behaviour, applied instantly (no transitions).
 * Phones: wordmark + status dot + one page link; no hamburger.
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { TransitionLink } from "./PageTransition";
import { landingNav, pages, site } from "@/content/site";

export default function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const onAbout = pathname.startsWith("/about");
  const root = useRef<HTMLElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  // /about: the film's sound is toggled from here; the Score reports its state
  const [sound, setSound] = useState(false);
  useEffect(() => {
    const onState = (e: Event) => setSound(Boolean((e as CustomEvent<{ on?: boolean }>).detail?.on));
    window.addEventListener("about:sound-state", onState);
    return () => window.removeEventListener("about:sound-state", onState);
  }, []);

  // First paint only: the header settles in after the page has started its own entrance.
  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.from("[data-hitem]", { opacity: 0, y: -8, duration: 1, stagger: 0.07, delay: 0.45, ease: "glide" });
    },
    { scope: root },
  );

  // Per route: hide/show on scroll, solid ground after 40px, active section.
  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const bg = bgRef.current;

      let hidden = false;
      let solid = false;
      let lastY = window.scrollY;
      let travel = 0;

      const setHidden = (h: boolean) => {
        if (h === hidden) return;
        // never slide a keyboard focus ring off screen
        if (h && el.querySelector(":focus-visible")) return;
        hidden = h;
        // Reduced motion keeps the behaviour (the header must not sit on top of
        // headlines while reading, especially over /about with no ground) but
        // drops the movement: an instant toggle.
        if (reduce) {
          gsap.set(el, { yPercent: h ? -105 : 0 });
          return;
        }
        gsap.to(el, {
          yPercent: h ? -105 : 0,
          duration: h ? 0.55 : 0.8,
          ease: h ? "power3.in" : "glide",
          overwrite: true,
        });
      };
      const setSolid = (s: boolean) => {
        if (s === solid || !bg) return;
        solid = s;
        if (reduce) gsap.set(bg, { opacity: s ? 1 : 0 });
        else gsap.to(bg, { opacity: s ? 1 : 0, duration: 0.45, ease: "power2.out", overwrite: true });
      };

      // on the landing page the header stays put through the hero: its wordmark
      // is where the hero's name lands (Hero.tsx)
      const heroEl = onAbout ? null : document.getElementById("top");
      const keepUntil = () => (heroEl ? Math.max(96, heroEl.offsetHeight * 0.85) : 96);
      const update = (y: number) => {
        const dy = y - lastY;
        lastY = y;
        setSolid(y > 40);
        if (y < keepUntil()) {
          travel = 0;
          setHidden(false);
          return;
        }
        // hysteresis: a few px of travel in one direction before reacting
        if (dy === 0) return;
        if (Math.sign(dy) !== Math.sign(travel)) travel = 0;
        travel += dy;
        if (travel > 12) setHidden(true);
        else if (travel < -8) setHidden(false);
      };

      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: (self) => update(self.scroll()),
      });
      update(window.scrollY);

      const onFocus = () => setHidden(false);
      const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      const onPointer = (e: PointerEvent) => {
        if (hidden && e.clientY < 56) setHidden(false);
      };
      el.addEventListener("focusin", onFocus);
      if (fine) window.addEventListener("pointermove", onPointer, { passive: true });

      // mark the landing section currently under the middle of the viewport
      let io: IntersectionObserver | null = null;
      if (!onAbout) {
        const links = new Map<Element, HTMLElement>();
        el.querySelectorAll<HTMLElement>("[data-nav]").forEach((a) => {
          const id = a.dataset.nav;
          const section = id ? document.getElementById(id) : null;
          if (section) links.set(section, a);
        });
        io = new IntersectionObserver(
          (entries) => {
            for (const en of entries) links.get(en.target)?.toggleAttribute("data-active", en.isIntersecting);
          },
          { rootMargin: "-48% 0px -51% 0px" },
        );
        links.forEach((_a, section) => io?.observe(section));
      }

      return () => {
        el.removeEventListener("focusin", onFocus);
        window.removeEventListener("pointermove", onPointer);
        io?.disconnect();
        el.querySelectorAll("[data-active]").forEach((a) => a.removeAttribute("data-active"));
      };
    },
    { scope: root, dependencies: [pathname], revertOnUpdate: true },
  );

  return (
    <header
      ref={root}
      className={`fixed inset-x-0 top-0 z-50 h-16 ${onAbout ? "mix-blend-difference" : ""}`}
    >
      {!onAbout && <div ref={bgRef} aria-hidden="true" className="absolute inset-0 bg-ink/80 opacity-0" />}

      <div className="frame gutter relative flex h-full items-center justify-between gap-6 lg:grid lg:grid-cols-12">
        <div data-hitem="" className="lg:col-span-3">
          <TransitionLink
            href={pages.interface.href}
            data-wordmark=""
            className="-mx-1 inline-flex h-11 items-center px-1 text-[15px] font-medium tracking-[-0.01em] text-paper"
          >
            {site.name}
          </TransitionLink>
        </div>

        {!onAbout && (
          <nav
            aria-label="Sections"
            data-hitem=""
            className="hidden md:block lg:col-span-4 lg:col-start-4 xl:col-span-3 xl:col-start-6"
          >
            <ul className="flex items-center gap-7">
              {landingNav.map((item, i) => (
                <li key={item.href}>
                  <TransitionLink
                    href={item.href}
                    data-nav={item.href.split("#")[1]}
                    className="group mono-label inline-flex h-11 items-center gap-2 text-mute transition-colors duration-300 hover:text-paper data-[active]:text-paper"
                  >
                    <span className="tnum text-dim transition-colors duration-300 group-data-[active]:text-violet-hi">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {item.label}
                  </TransitionLink>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div
          data-hitem=""
          className={`flex items-center gap-6 ${
            onAbout
              ? "justify-end lg:col-span-3 lg:col-start-10"
              : "justify-end lg:col-span-5 lg:col-start-8 lg:justify-between xl:col-span-4 xl:col-start-9"
          }`}
        >
          {!onAbout && (
            <p className="flex items-center gap-2.5">
              <span className="status-dot" aria-hidden="true" />
              <span className="mono-label hidden text-mute sm:inline">{site.status.short}</span>
              <span className="sr-only sm:hidden">{site.status.long}</span>
            </p>
          )}

          {onAbout ? (
            <span className="flex items-center gap-6">
              {/* the page plays itself (src/components/about/PlayMode.tsx listens) */}
              <button
                type="button"
                data-play-control=""
                onClick={() => window.dispatchEvent(new CustomEvent("about:play"))}
                className="group mono-label -mx-1 hidden h-11 items-center gap-2 px-1 text-paper motion-safe:md:inline-flex"
              >
                <svg aria-hidden="true" viewBox="0 0 8 10" className="h-2.5 w-2 fill-current transition-transform duration-300 ease-glide group-hover:translate-x-0.5">
                  <path d="M0 0l8 5-8 5z" />
                </svg>
                Play
              </button>
              {/* the film's sound, synthesised live, off until asked for (Score.tsx listens) */}
              <button
                type="button"
                aria-pressed={sound}
                onClick={() => window.dispatchEvent(new CustomEvent("about:sound"))}
                className="mono-label -mx-1 hidden h-11 items-center gap-2 px-1 text-paper md:inline-flex"
              >
                <span aria-hidden="true" className="flex h-2.5 items-end gap-[2px]">
                  <span className={`block w-px bg-current ${sound ? "h-2.5" : "h-1"}`} />
                  <span className={`block w-px bg-current ${sound ? "h-1.5" : "h-1"}`} />
                  <span className={`block w-px bg-current ${sound ? "h-2" : "h-1"}`} />
                </span>
                Sound <span className={sound ? "text-violet-hi" : "text-mute"}>{sound ? "on" : "off"}</span>
              </button>
              {/* opens the chapter index (src/components/about/ChapterIndex.tsx listens) */}
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => window.dispatchEvent(new CustomEvent("about:index"))}
                className="group mono-label -mx-1 inline-flex h-11 items-center gap-2.5 px-1 text-paper"
              >
                <span aria-hidden="true" className="flex w-3 flex-col gap-[3px]">
                  <span className="block h-px w-full bg-current transition-transform duration-300 ease-glide group-hover:translate-x-0.5" />
                  <span className="block h-px w-2 bg-current" />
                  <span className="block h-px w-full bg-current transition-transform duration-300 ease-glide group-hover:-translate-x-0.5" />
                </span>
                Index
              </button>
              <TransitionLink
                href={pages.interface.href}
                aria-label={`Back to ${pages.interface.label}`}
                className="group mono-label -mx-1 inline-flex h-11 items-center gap-2 px-1 text-paper"
              >
                <span
                  aria-hidden="true"
                  className="transition-transform duration-300 ease-glide group-hover:-translate-x-1"
                >
                  ←
                </span>
                {pages.interface.short}
              </TransitionLink>
            </span>
          ) : (
            <span className="flex items-center gap-6">
              {/* the contact links live in the footer; one hop from anywhere */}
              <TransitionLink
                href="/#contact"
                className="mono-label -mx-1 hidden h-11 items-center px-1 text-mute transition-colors duration-300 hover:text-paper md:inline-flex"
              >
                Contact
              </TransitionLink>
              <TransitionLink
                href={pages.story.href}
                className="group mono-label -mx-1 inline-flex h-11 items-center gap-1.5 px-1 text-paper"
              >
                {pages.story.short}
                <span
                  aria-hidden="true"
                  className="transition-transform duration-300 ease-glide group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                >
                  ↗
                </span>
              </TransitionLink>
            </span>
          )}
        </div>
      </div>
    </header>
  );
}

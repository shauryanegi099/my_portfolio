"use client";

/**
 * <ChapterIndex> — the navigation of /about, where the film is the menu.
 *
 * Opened from the header ("Index"). The chapters step back, the particle film
 * comes forward, and the six stops of the story are listed in large type.
 * Hovering or focusing a stop does not show a thumbnail of it: the film itself
 * reorganises into that chapter's formation, live, behind the list
 * (stageBus.preview). Choosing one jumps there while the page is still
 * hidden, so the chapter is simply there when the list clears.
 *
 * It also carries the film's two controls, for screens where the header has
 * no room for them: Play (the page plays itself) and Sound.
 *
 * It is a real modal dialog: the page and HUD are inert while it is open,
 * focus starts on the chapter you are in, ↑ ↓ Home End move between stops,
 * Enter goes, Esc (or Close, or Index again) leaves, and focus returns to
 * where it was. Smooth scrolling is paused underneath.
 * Reduced motion: no staggered reveal; the film cuts between formations.
 */
import { useEffect, useRef, useState } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { getLenis, scrollToTarget } from "@/components/system/SmoothScroll";
import { chapters, opening } from "@/content/story";
import { CHAPTER_TOTAL, HUD_SECTIONS } from "./hud/sections";
import { chapterSnapshot } from "./hud/tracker";
import { stageBus } from "./stage/stageBus";

/** The header's button fires this; the index toggles on it. */
export const INDEX_EVENT = "about:index";

/**
 * Film formation shown for each stop (indices into the stage's formations:
 * 1 title card · 2 CRT screen · 4 surface · 6 Monte Carlo paths ·
 * 8 constellation · 9 network). Literals on purpose: importing the stage
 * would pull three.js into this chunk.
 */
const FILM = [1, 2, 4, 6, 8, 9];
/** One sentence per stop: the opening's tag, then each chapter's title. */
const LINES = [opening.tag, ...chapters.map((c) => c.title)];

export default function ChapterIndex() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [here, setHere] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  /** what had focus when the index opened (the header's button) */
  const returnTo = useRef<HTMLElement | null>(null);
  const [sound, setSound] = useState(false);

  useEffect(() => {
    const onState = (e: Event) => setSound(Boolean((e as CustomEvent<{ on?: boolean }>).detail?.on));
    window.addEventListener("about:sound-state", onState);
    return () => window.removeEventListener("about:sound-state", onState);
  }, []);

  /* open / close on the header's event */
  useEffect(() => {
    const toggle = () => {
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && !root.current?.contains(focused)) returnTo.current = focused;
      const at = chapterSnapshot().active;
      setHere(at);
      setActive(at);
      setOpen((v) => !v);
    };
    window.addEventListener(INDEX_EVENT, toggle);
    return () => window.removeEventListener(INDEX_EVENT, toggle);
  }, []);

  /* while open: the page is inert and still, the film is held */
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const main = document.getElementById("main");
    const hud = document.querySelector<HTMLElement>("[data-about-hud]");
    const plate = stageBus.plate;

    html.classList.add("index-open");
    getLenis()?.stop();
    if (main) main.inert = true;
    if (hud) {
      hud.inert = true;
      hud.style.opacity = "0";
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
      html.classList.remove("index-open");
      if (main) main.inert = false;
      if (hud) {
        hud.inert = false;
        hud.style.opacity = "";
      }
      getLenis()?.start();
      stageBus.preview = -1;
      stageBus.plate = plate;
      returnTo.current?.focus({ preventScroll: true });
    };
  }, [open]);

  /* the film follows the highlighted stop */
  useEffect(() => {
    if (!open) return;
    stageBus.preview = FILM[active] ?? 0;
    if (active !== 2) return;
    // chapter 02 has five mathematics: let the surface run through them
    let k = 0;
    stageBus.plate = 0;
    const id = window.setInterval(() => {
      k = (k + 1) % 5;
      stageBus.plate = k;
    }, 1700);
    return () => window.clearInterval(id);
  }, [open, active]);

  /* reveal + initial focus */
  useGSAP(
    () => {
      if (!open) return;
      const el = root.current;
      if (!el) return;
      rows.current[here]?.focus({ preventScroll: true });
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.from(el.querySelectorAll("[data-rise]"), {
        yPercent: 118,
        duration: 1.05,
        stagger: 0.055,
        ease: "glide",
        delay: 0.08,
      });
      gsap.from(el.querySelectorAll("[data-rule]"), {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 1.2,
        stagger: 0.04,
        ease: "glide",
      });
    },
    { scope: root, dependencies: [open, here] },
  );

  const go = (i: number) => {
    let top = chapterSnapshot().tops[i];
    if (!Number.isFinite(top)) {
      const el = document.getElementById(HUD_SECTIONS[i].id);
      top = el ? el.getBoundingClientRect().top + window.scrollY : 0;
    }
    setOpen(false);
    // jump once the page is live again (the effect cleanup restarts Lenis),
    // while the chapters are still fading back in
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => scrollToTarget(Math.max(0, top), { immediate: true }));
    });
  };

  /** hand the scroll to the page (PlayMode), once the index has let go of it */
  const play = () => {
    setOpen(false);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("about:play")));
    });
  };

  const onListKey = (e: React.KeyboardEvent) => {
    const last = HUD_SECTIONS.length - 1;
    let next = -1;
    if (e.key === "ArrowDown") next = Math.min(last, active + 1);
    else if (e.key === "ArrowUp") next = Math.max(0, active - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    if (next < 0) return;
    e.preventDefault();
    rows.current[next]?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-labelledby="chapter-index-title"
      aria-hidden={!open}
      inert={!open}
      data-open={open ? "" : undefined}
      // Visibility flips at once on open (the list must be focusable in the
      // same frame) and only after the fade on close.
      className="invisible fixed inset-0 z-[45] opacity-0 [transition:opacity_0.3s_var(--ease-swift),visibility_0s_linear_0.3s] data-[open]:visible data-[open]:opacity-100 data-[open]:[transition:opacity_0.3s_var(--ease-swift),visibility_0s]"
    >
      <div className="gutter flex h-full flex-col justify-center pt-16">
        <div className="frame">
          <div className="mb-6 flex items-center gap-4 md:mb-10">
            <h2 id="chapter-index-title" className="mono-label text-paper">
              Index
            </h2>
            <span data-rule="" aria-hidden="true" className="h-px w-16 bg-line-strong md:w-40" />
            <span className="mono-label text-mute">{`00 to ${CHAPTER_TOTAL}`}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mono-label -mr-2 ml-auto inline-flex h-11 items-center gap-2 px-2 text-mute transition-colors duration-300 hover:text-paper"
            >
              Close
              <span aria-hidden="true" className="text-dim">
                esc
              </span>
            </button>
          </div>

          {/* arrow keys rove between the buttons inside */}
          <ol onKeyDown={onListKey}>
            {HUD_SECTIONS.map((s, i) => (
              <li key={s.id} className="relative">
                <span data-rule="" aria-hidden="true" className="absolute inset-x-0 top-0 block h-px bg-line" />
                <button
                  ref={(el) => {
                    rows.current[i] = el;
                  }}
                  type="button"
                  onClick={() => go(i)}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") setActive(i);
                  }}
                  onFocus={() => setActive(i)}
                  aria-current={i === here ? "location" : undefined}
                  data-active={i === active ? "" : undefined}
                  className="group grid w-full grid-cols-12 items-baseline gap-x-4 py-3 text-left text-mute transition-colors duration-500 ease-glide data-[active]:bg-void/60 data-[active]:text-paper md:gap-x-6 md:py-[clamp(0.6rem,1.9vh,1.15rem)]"
                >
                  <span className="mono-label tnum col-span-2 flex items-center gap-2 md:col-span-1">
                    <span
                      aria-hidden="true"
                      className="block h-3 w-px origin-center scale-y-0 bg-violet transition-transform duration-500 ease-glide group-data-[active]:scale-y-100"
                    />
                    {s.index}
                  </span>
                  <span className="col-span-10 block overflow-clip pb-[0.14em] md:col-span-6">
                    <span
                      data-rise=""
                      // the film behind can be bright (the title card, the galaxy): a
                      // void halo keeps every row readable over it
                      className="block text-[length:clamp(1.9rem,8.2vw,2.75rem)] font-medium leading-[1.04] tracking-[-0.035em] [text-shadow:0_0_14px_var(--color-void),0_0_3px_var(--color-void)] md:text-[length:clamp(2.25rem,min(4.9vw,7.6vh),4.4rem)]"
                    >
                      {s.label}
                    </span>
                  </span>
                  <span className="col-span-10 col-start-3 mt-1 block text-lead text-fog opacity-0 transition-opacity duration-500 group-data-[active]:opacity-100 md:col-span-5 md:col-start-8 md:mt-0 md:max-w-[34ch] md:text-[0.95rem] md:leading-snug">
                    {LINES[i]}
                    {i === here && <span className="mono-label ml-3 whitespace-nowrap text-violet-hi">You are here</span>}
                  </span>
                </button>
              </li>
            ))}
            <li aria-hidden="true" className="relative h-px">
              <span data-rule="" className="absolute inset-x-0 top-0 block h-px bg-line" />
            </li>
          </ol>

          <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-1 md:mt-6">
            <button
              type="button"
              data-play-control=""
              onClick={play}
              className="group mono-label -mx-1 inline-flex h-11 items-center gap-2 px-1 text-paper transition-colors duration-300 hover:text-violet-hi motion-reduce:hidden"
            >
              <svg aria-hidden="true" viewBox="0 0 8 10" className="h-2.5 w-2 fill-current">
                <path d="M0 0l8 5-8 5z" />
              </svg>
              Play the film
            </button>
            <button
              type="button"
              aria-pressed={sound}
              onClick={() => window.dispatchEvent(new CustomEvent("about:sound"))}
              className="mono-label -mx-1 inline-flex h-11 items-center gap-2 px-1 text-paper transition-colors duration-300 hover:text-violet-hi"
            >
              Sound <span className={sound ? "text-violet-hi" : "text-mute"}>{sound ? "on" : "off"}</span>
            </button>
            <p className="mono-label hidden text-dim md:ml-auto md:block">
              The film behind this list shows the chapter you point at.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

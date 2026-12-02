"use client";

/**
 * HERO (#top) — the instrument panel's first reading, and it reads the name.
 *
 *   ┌──────────────────────────────────────────── VectorField (FIG. 1, full bleed)
 *   │  SHAURYA NEGI                                 h1: the masthead, fitted to
 *   │  (the field's filings wrap the letterforms)   the frame's width
 *   │  Curiosity compiles        ┌ TerminalCard ┐
 *   │  into code.                │ $ whoami     │
 *   │  intro (36ch)              └──────────────┘
 *   │  NOW / BEFORE / SINCE
 *   │ ─────────────────────────────────────────────────── status bar
 *   │  FIG. 1 · caption       DIRECTIONS × 3
 *
 * The name is the hero. Choreography (once, on mount):
 *   1. it COMPILES: every letter starts as a cycling code glyph (Geist Mono,
 *      violet) and locks into its letterform left to right, each lock a violet
 *      flash and a heavy strike that settles to the resting weight, each lock
 *      a ripple through the field;
 *   2. once compiled, the field takes hold of it: its filings settle tangent to
 *      the outlines (VectorField `halo`) and a band of light sweeps along it;
 *   3. the tagline, intro, facts, status bar and terminal arrive quietly.
 * The cursor is a point charge: letters near it gain weight (the widths of
 * Host Grotesk do not change with weight, so nothing reflows) and a click
 * sends a ring through the field that makes the letters kick as it passes.
 *
 * Scroll (desktop): the name leaves its field and rides the page up, shrinking
 * about its cap-height centre so that it reaches the header line at exactly
 * the wordmark's size, and the wordmark takes over. Phones: the wordmark fades in once the name has
 * scrolled under the header. Reduced motion: everything in its final state,
 * the field static with its filings in place, the wordmark always shown.
 */
import { Fragment, useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { hero } from "@/content/landing";
import { site } from "@/content/site";
import { measureAdvances } from "@/components/about/next/fitLines";
import VectorField, { type FieldApi } from "./VectorField";
import TerminalCard from "./TerminalCard";

const NAME = site.name;
const WORDS = NAME.split(" ");
/** glyphs the letters cycle through while the name compiles */
const CODE = "01{}<>[]/=+;:*#$_\\|";
const PAPER = "#ecebe6";
const VIOLET_HI = "#b6abff";
/** resting / striking weights (Host Grotesk is variable; widths do not change) */
const REST = 500;
const STRIKE = 720;
const LENS = 230;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Content-area box of an element's own text (top = baseline − ascent), via a Range. */
function textBox(el: Element) {
  const r = document.createRange();
  const node = Array.from(el.childNodes).find((c) => c.nodeType === Node.TEXT_NODE) ?? el;
  r.selectNodeContents(node);
  return r.getBoundingClientRect();
}

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const inkRef = useRef<HTMLSpanElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const field = useRef<FieldApi | null>(null);

  useGSAP(
    (_ctx, contextSafe) => {
      const section = root.current;
      const h1 = nameRef.current;
      const ink = inkRef.current;
      if (!section || !h1 || !ink || !contextSafe) return;
      const chars = Array.from(ink.querySelectorAll<HTMLElement>("[data-ch]"));
      const revealAll = () =>
        section.querySelectorAll("[data-reveal]").forEach((el) => {
          // the terminal manages its own screen
          if (!el.hasAttribute("data-screen")) el.setAttribute("data-revealed", "");
        });

      /* kerning: lock every letter box to its kerned advance (inline-block
         letters are shaped one by one and would lose it) */
      const lockKerning = () => {
        const adv = measureAdvances(h1, WORDS);
        if (!adv) return;
        let k = 0;
        adv.words.forEach((w) =>
          w.forEach((a) => {
            const el = chars[k++];
            if (el) {
              el.style.width = `${a}em`;
              el.style.letterSpacing = "0";
            }
          }),
        );
      };
      lockKerning();
      document.fonts?.ready.then(() => {
        lockKerning();
        field.current?.refreshName();
      });

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        revealAll();
        // the field is static; its filings are simply there
        window.requestAnimationFrame(() => {
          field.current?.refreshName();
          field.current?.setHalo(1);
        });
        return;
      }

      /* ---------------------------------------------------------------- */
      /* 1. the name compiles                                              */
      /* ---------------------------------------------------------------- */
      let compiled = false;
      const pick = () => CODE[(Math.random() * CODE.length) | 0];
      const locked = chars.map(() => false);
      // The letter keeps its place (transparent) so layout, kerning and the
      // field's outline never move; the code glyph is drawn over it.
      const glyphs = chars.map((c) => {
        const g = document.createElement("span");
        g.setAttribute("aria-hidden", "true");
        g.style.cssText =
          "position:absolute;left:-0.2em;right:-0.2em;top:0;text-align:center;font-family:var(--font-geist-mono);font-weight:400;letter-spacing:0;color:" +
          VIOLET_HI;
        g.textContent = pick();
        c.style.position = "relative";
        c.style.color = "transparent";
        c.appendChild(g);
        return g;
      });
      gsap.set(chars, { opacity: 0 });
      ink.setAttribute("data-revealed", "");

      // the code glyphs cycle every fourth frame until each letter locks
      let frame = 0;
      const cycle = () => {
        if ((frame++ & 3) !== 0) return;
        for (let i = 0; i < chars.length; i++) if (!locked[i]) glyphs[i].textContent = pick();
      };
      gsap.ticker.add(cycle);

      const center = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 };
      };
      const lock = (i: number) => {
        const c = chars[i];
        if (locked[i]) return;
        locked[i] = true;
        glyphs[i].remove();
        gsap.fromTo(c, { color: VIOLET_HI }, { color: PAPER, duration: 1.1, ease: "power2.out", clearProps: "color" });
        gsap.fromTo(c, { fontWeight: STRIKE }, { fontWeight: REST, duration: 1.3, ease: "glide" });
        gsap.fromTo(c, { scale: 1.08 }, { scale: 1, duration: 0.9, ease: "glide", transformOrigin: "50% 70%" });
        const p = center(c);
        field.current?.pulseAt(p.x, p.y, 0.4);
      };

      const intro = gsap.timeline({ delay: 0.15 });
      intro.to(chars, { opacity: 1, duration: 0.35, stagger: 0.025, ease: "power1.out" }, 0);
      chars.forEach((_, i) => {
        intro.call(() => lock(i), [], 0.6 + i * 0.085 + ((i * 37) % 11) * 0.006);
      });
      const done = 0.6 + chars.length * 0.085 + 0.12;
      intro.call(
        () => {
          compiled = true;
          gsap.ticker.remove(cycle);
          chars.forEach((c, i) => {
            if (!locked[i]) lock(i);
          });
          field.current?.refreshName();
          field.current?.setHalo(1);
          wakeLens();
        },
        [],
        done,
      );

      /* ---------------------------------------------------------------- */
      /* 2. everything else arrives quietly                                */
      /* ---------------------------------------------------------------- */
      const q = gsap.utils.selector(section);
      const tl = gsap.timeline({ delay: 1.05 });
      tl.from(q("[data-tagline] > span"), { yPercent: 110, opacity: 0, duration: 1.2, stagger: 0.1, ease: "glide" }, 0)
        .from(q("[data-intro]"), { opacity: 0, duration: 1.3, ease: "power2.out" }, 0.25)
        .from(q("[data-fact-rule]"), { scaleX: 0, transformOrigin: "left center", duration: 1.4, stagger: 0.08 }, 0.3)
        .from(q("[data-fact]"), { opacity: 0, duration: 1, stagger: 0.08, ease: "power2.out" }, 0.45)
        .from(q("[data-foot-rule]"), { scaleX: 0, transformOrigin: "left center", duration: 1.8 }, 0.1)
        .from(q("[data-foot-item]"), { opacity: 0, duration: 1, stagger: 0.06, ease: "power2.out" }, 0.7);
      revealAll();

      /* ---------------------------------------------------------------- */
      /* 3. the cursor: a lens of weight, and kicks when a ring passes     */
      /* ---------------------------------------------------------------- */
      const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      const weight = chars.map(() => REST);
      let px = -1e4;
      let py = -1e4;
      let lensOn = false;
      let lensTicking = false;
      const cx = new Float32Array(chars.length);
      const cy = new Float32Array(chars.length);
      const lensTick = () => {
        if (!compiled) return;
        const size = parseFloat(getComputedStyle(h1).fontSize) || 100;
        const sig2 = 2 * (size * 0.62) * (size * 0.62);
        // all reads first, then all writes: one layout per frame at most
        if (lensOn) {
          for (let i = 0; i < chars.length; i++) {
            const c = center(chars[i]);
            cx[i] = c.x;
            cy[i] = c.y;
          }
        }
        let moving = false;
        for (let i = 0; i < chars.length; i++) {
          let target = REST;
          if (lensOn) {
            const dx = cx[i] - px;
            const dy = (cy[i] - py) * 1.4;
            target += LENS * Math.exp(-(dx * dx + dy * dy) / sig2);
          }
          const d = target - weight[i];
          if (Math.abs(d) < 1) weight[i] = target;
          else {
            weight[i] += d * 0.14;
            moving = true;
          }
          if (!gsap.isTweening(chars[i])) chars[i].style.fontWeight = String(Math.round(weight[i] / 10) * 10);
        }
        if (!moving) {
          gsap.ticker.remove(lensTick);
          lensTicking = false;
        }
      };
      function wakeLens() {
        if (!fine || lensTicking) return;
        lensTicking = true;
        gsap.ticker.add(lensTick);
      }
      const onMove = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        px = e.clientX;
        py = e.clientY;
        lensOn = true;
        wakeLens();
      };
      const onLeave = () => {
        lensOn = false;
        wakeLens();
      };
      const onDown = contextSafe((e: PointerEvent) => {
        if (!compiled || e.pointerType === "touch") return;
        if (e.target instanceof Element && e.target.closest("a, button, input, [role='button']")) return;
        // the field fires its own ring; the letters feel it when it reaches them
        chars.forEach((c) => {
          const p = center(c);
          const delay = Math.hypot(p.x - e.clientX, p.y - e.clientY) / 820;
          gsap.to(c, {
            keyframes: [
              { yPercent: -7, duration: 0.13, ease: "power2.out" },
              { yPercent: 0, duration: 0.95, ease: "glide" },
            ],
            delay,
            overwrite: "auto",
          });
        });
      });
      section.addEventListener("pointermove", onMove, { passive: true });
      section.addEventListener("pointerleave", onLeave, { passive: true });
      section.addEventListener("pointerdown", onDown, { passive: true });

      /* ---------------------------------------------------------------- */
      /* 4. scroll                                                         */
      /* ---------------------------------------------------------------- */
      const mm = gsap.matchMedia();
      const leave = { trigger: section, start: "top top", end: "bottom top", invalidateOnRefresh: true };
      mm.add("(min-width: 768px)", () => {
        const lag = gsap.timeline({ scrollTrigger: { ...leave, scrub: 0.6 } });
        lag
          .to([headRef.current, footRef.current], { y: () => window.innerHeight * 0.15, ease: "none", duration: 1 }, 0)
          .to([headRef.current, footRef.current], { opacity: 0.08, ease: "none", duration: 0.6 }, 0.4)
          .to(termRef.current, { y: () => -window.innerHeight * 0.07, opacity: 0.2, ease: "none", duration: 1 }, 0);
      });
      gsap.to(fieldRef.current, { opacity: 0.4, ease: "none", scrollTrigger: { ...leave, scrub: true } });

      // desktop: the name shrinks into the header and becomes the wordmark
      mm.add("(min-width: 1024px)", () => {
        const wm = document.querySelector<HTMLElement>("header [data-wordmark]");
        if (!wm) return;
        let geo: { ayDoc: number; dx: number; wy: number; s: number; ox: number; oy: number } | null = null;
        // the move lasts exactly as long as the name takes to scroll up to the header line
        const span = () => (geo ? Math.max(80, geo.ayDoc - geo.wy) : Math.round(window.innerHeight * 0.2));

        const measure = () => {
          gsap.set(ink, { clearProps: "transform,opacity" });
          const first = chars[0];
          const last = chars[chars.length - 1];
          if (!first || !last) return;
          const size = parseFloat(getComputedStyle(h1).fontSize) || 100;
          const wSize = parseFloat(getComputedStyle(wm).fontSize) || 15;
          const nb = textBox(first);
          const wb = textBox(wm);
          const ir = ink.getBoundingClientRect();
          const fr = first.getBoundingClientRect();
          const lr = last.getBoundingClientRect();
          // cap-height centre: baseline − 0.35em; the text box top is baseline − ascent
          const fAsc = 1.01 / 1.33;
          const nCap = nb.top + nb.height * fAsc - 0.35 * size;
          const wCap = wb.top + wb.height * fAsc - 0.35 * wSize;
          const nameW = lr.right - fr.left;
          geo = {
            ayDoc: nCap + window.scrollY,
            dx: wb.left - fr.left,
            wy: wCap,
            s: wb.width / Math.max(1, nameW),
            ox: fr.left - ir.left,
            oy: nCap - ir.top,
          };
        };

        const apply = (y: number) => {
          if (!geo) return;
          // The name rides the page up (no vertical correction: it scrolls with
          // everything else) and shrinks about its cap-height centre as it goes,
          // so it never closes on what is below it. When that centre reaches
          // the header line it is exactly the size of the wordmark, which takes over.
          const p = clamp01(y / span());
          gsap.set(ink, {
            x: geo.dx * p,
            y: 0,
            scale: Math.pow(geo.s, p),
            transformOrigin: `${geo.ox}px ${geo.oy}px`,
            opacity: 1 - smooth(0.8, 0.97, p),
          });
          gsap.set(wm, { opacity: smooth(0.8, 0.97, p) });
          // the name lets go of its field the moment it moves (the field stays
          // in the page; the name does not)
          if (compiled) field.current?.setHalo(p < 0.004 ? 1 : 0);
        };

        const st = gsap.timeline({
          scrollTrigger: {
            trigger: section,
            start: "top top",
            end: () => `+=${span()}`,
            invalidateOnRefresh: true,
            onRefresh: (self) => {
              measure();
              apply(self.scroll());
            },
            onUpdate: (self) => apply(self.scroll()),
          },
        });
        measure();
        apply(window.scrollY);
        return () => {
          st.scrollTrigger?.kill();
          st.kill();
          gsap.set(wm, { clearProps: "opacity" });
          gsap.set(ink, { clearProps: "transform,opacity" });
        };
      });

      // smaller screens: as the name slides under the header it fades out and
      // the wordmark fades in (the header's ground would only half hide it)
      mm.add("(max-width: 1023.98px)", () => {
        const wm = document.querySelector<HTMLElement>("header [data-wordmark]");
        if (!wm) return;
        const handoff = { trigger: h1, start: "top 56px", end: "center 56px", scrub: true };
        const a = gsap.fromTo(wm, { opacity: 0 }, { opacity: 1, ease: "none", scrollTrigger: { ...handoff } });
        const b = gsap.fromTo(ink, { opacity: 1 }, { opacity: 0, ease: "none", scrollTrigger: { ...handoff } });
        return () => {
          [a, b].forEach((t) => {
            t.scrollTrigger?.kill();
            t.kill();
          });
          gsap.set(wm, { clearProps: "opacity" });
          gsap.set(ink, { clearProps: "opacity" });
        };
      });

      return () => {
        gsap.ticker.remove(cycle);
        gsap.ticker.remove(lensTick);
        glyphs.forEach((g) => g.remove());
        chars.forEach((c) => {
          c.style.color = "";
          c.style.position = "";
        });
        section.removeEventListener("pointermove", onMove);
        section.removeEventListener("pointerleave", onLeave);
        section.removeEventListener("pointerdown", onDown);
        mm.revert();
      };
    },
    { scope: root },
  );

  return (
    <section
      id="top"
      ref={root}
      aria-labelledby="hero-title"
      data-cursor="crosshair"
      className="relative isolate overflow-x-clip"
    >
      {/* FIG. 1: full-bleed live field; the name holds it */}
      <div
        ref={fieldRef}
        className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,#000_0%,#000_46%,rgb(0_0_0/0.4)_66%,rgb(0_0_0/0.18)_100%)] md:[mask-image:linear-gradient(to_bottom,#000_0%,#000_60%,rgb(0_0_0/0.3)_90%,transparent_100%)]"
      >
        <VectorField
          className="absolute inset-0"
          hostRef={root}
          originRef={nameRef}
          avoidRef={termRef}
          readoutRef={readoutRef}
          nameRef={nameRef}
          idleRef={nameRef}
          apiRef={field}
        />
      </div>

      <div className="frame gutter relative grid min-h-[100svh] grid-cols-12 content-start gap-x-4 md:grid-rows-[auto_1fr_auto] md:content-stretch md:gap-x-6">
        {/* the masthead: the name, fitted to the frame (one line from md, two on phones) */}
        <div className="col-span-12 pt-[calc(4rem+5svh)] [container-type:inline-size] md:pt-[calc(4rem+3.5svh)]">
          <h1
            id="hero-title"
            ref={nameRef}
            className="font-medium leading-[0.86] tracking-[-0.045em] text-paper text-[length:min(calc(100cqw/3.42),26svh)] md:text-[length:min(calc(100cqw/5.6),25svh)]"
          >
            <span className="sr-only">{NAME}</span>
            <span ref={inkRef} aria-hidden="true" data-reveal="" className="block whitespace-nowrap will-change-transform">
              {WORDS.map((w, wi) => (
                <Fragment key={w}>
                  <span className="block md:inline">
                    {Array.from(w).map((ch, ci) => (
                      <span key={ci} data-ch={ch} className="inline-block">
                        {ch}
                      </span>
                    ))}
                  </span>
                  {wi < WORDS.length - 1 && <span className="hidden md:inline"> </span>}
                </Fragment>
              ))}
            </span>
          </h1>
        </div>

        {/* what the name does: tagline, intro, facts (left) · terminal (right) */}
        <div ref={headRef} className="col-span-12 mt-8 md:col-span-6 md:mt-[4.5svh] lg:col-span-6">
          <p
            data-tagline=""
            data-reveal=""
            className="overflow-clip pb-[0.12em] text-[length:clamp(1.85rem,3.2vw,3.1rem)] font-medium leading-[1.02] tracking-[-0.035em] text-paper"
          >
            {hero.headline.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </p>
          <p
            data-intro=""
            data-reveal=""
            className="mt-6 max-w-[40ch] text-lead text-fog md:mt-7"
          >
            {hero.intro}
          </p>

          {/* facts: a datasheet row (phones: a key/value list) */}
          <dl className="mt-8 grid grid-cols-1 md:mt-10 md:grid-cols-3 md:gap-x-6">
            {hero.facts.map((f) => (
              <div
                key={f.key}
                data-fact=""
                data-reveal=""
                className="relative grid grid-cols-[5.5rem_1fr] items-baseline gap-x-4 py-2.5 md:block md:pb-0 md:pt-3"
              >
                <span aria-hidden="true" data-fact-rule="" className="absolute inset-x-0 top-0 h-px bg-line-strong" />
                <dt className="mono-label text-mute">{f.key}</dt>
                <dd className="mono-text text-paper md:mt-1.5">{f.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div
          ref={termRef}
          className="col-span-12 mt-12 md:col-span-6 md:col-start-7 md:mt-[4.5svh] lg:col-span-5 lg:col-start-8 xl:col-span-4 xl:col-start-9"
        >
          <TerminalCard />
        </div>

        {/* status bar: figure caption + live readout, the three directions */}
        <div ref={footRef} className="col-span-12 mt-12 self-end pb-5 md:mt-8">
          <div className="relative grid grid-cols-12 gap-x-4 gap-y-5 pt-4 md:gap-x-6 md:gap-y-4">
            <span aria-hidden="true" data-foot-rule="" className="absolute inset-x-0 top-0 h-px bg-line-strong" />

            <div className="col-span-12 flex flex-col gap-1.5 lg:col-span-5">
              <p data-foot-item="" data-reveal="" className="font-mono text-meta tracking-[0.01em] text-mute">
                <span className="mono-label text-paper">{hero.figure.title}</span>
                <span aria-hidden="true" className="px-2 text-dim">
                  ·
                </span>
                {hero.figure.caption}
                <span className="pointer-coarse:hidden"> Click to pulse.</span>
                <span className="hidden pointer-coarse:inline"> Tap to place it.</span>
              </p>
              <p
                data-foot-item=""
                data-reveal=""
                aria-hidden="true"
                className="whitespace-pre font-mono text-meta tracking-[0.01em] text-fog"
              >
                <span ref={readoutRef} className="tnum">
                  |F| = 0.000  (x 0.50, y 0.50)
                </span>
              </p>
            </div>

            <ul
              aria-label="Directions"
              className="col-span-12 grid grid-cols-1 gap-y-1.5 md:grid-cols-3 md:gap-x-6 lg:col-span-7 lg:col-start-6 xl:grid-cols-7"
            >
              {hero.directions.map((d, i) => (
                <li
                  key={d}
                  data-foot-item=""
                  data-reveal=""
                  className={`mono-label text-mute ${i === 2 ? "xl:col-span-3" : "xl:col-span-2"}`}
                >
                  {d}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

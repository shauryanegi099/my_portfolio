"use client";

/**
 * SiteFooter (landing): quiet, on the same columns as the hero's datasheet.
 *
 *   ───────────────────────────────────────────────────────────────────────
 *   PAGES                          ELSEWHERE
 *   01  The engineering interface  GitHub    ‹github.com/your-username›  ↗
 *   02  The human behind the code  LinkedIn  ‹linkedin.com/in/…›         ↗
 *                                  Email     ‹you@example.com›           →
 *
 *   Designed and engineered by … (colophon, mono)             Back to top ↑
 *
 * The page names are the site's own (`pages`); the current one is marked.
 * Social links stay real links even while they are placeholders (they wear
 * the Placeholder marker). Back to top: Lenis scroll + focus moves to the
 * header's first link so keyboard users land at the top too. The one moving
 * part is the top hairline drawing in once.
 */
import { usePathname } from "next/navigation";
import { useRef, type MouseEvent } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { colophon, pages, socialLinks } from "@/content/site";
import { TransitionLink } from "@/components/system/PageTransition";
import { scrollToTarget } from "@/components/system/SmoothScroll";
import Placeholder from "@/components/ui/Placeholder";

const PAGE_LIST = [pages.interface, pages.story];

function scheme(href: string) {
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(href);
  return m ? m[1].toLowerCase() : "";
}

function backToTop(e: MouseEvent<HTMLAnchorElement>) {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  scrollToTarget(0);
  // move focus to the start of the page without a second (instant) jump
  document.querySelector<HTMLElement>("header a[href]")?.focus({ preventScroll: true });
}

export default function SiteFooter() {
  const root = useRef<HTMLElement>(null);
  const pathname = usePathname() ?? "/";

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rule = root.current?.querySelector("[data-foot-rule]");
      if (!rule) return;
      gsap.from(rule, {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 1.8,
        ease: "glide",
        scrollTrigger: { trigger: rule, start: "top 96%", once: true },
      });
    },
    { scope: root },
  );

  return (
    <footer ref={root} className="gutter relative pb-8 pt-16 md:pb-10 md:pt-24">
      <div className="frame">
        <span data-foot-rule="" aria-hidden="true" className="block h-px bg-line-strong" />

        <div className="grid grid-cols-12 gap-x-4 gap-y-12 pt-8 md:gap-x-6 md:pt-10">
          {/* the two pages, as the site names them */}
          <nav aria-labelledby="foot-pages" className="col-span-12 md:col-span-6 lg:col-span-5">
            <h2 id="foot-pages" className="mono-label text-mute">
              Pages
            </h2>
            <ul className="mt-4">
              {PAGE_LIST.map((p, i) => {
                const current = pathname === p.href;
                return (
                  <li key={p.href}>
                    <TransitionLink
                      href={p.href}
                      aria-current={current ? "page" : undefined}
                      className="group flex min-h-11 items-baseline gap-4 py-2"
                    >
                      <span
                        className={`mono-label tnum w-6 shrink-0 ${current ? "text-violet-hi" : "text-mute"}`}
                        aria-hidden="true"
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="relative text-lead text-paper">
                        {p.label}
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-paper transition-transform duration-500 ease-glide group-hover:scale-x-100 group-focus-visible:scale-x-100"
                        />
                      </span>
                      {current ? (
                        <span className="mono-label text-mute">Here</span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="text-mute transition-[transform,color] duration-500 ease-glide group-hover:translate-x-1 group-hover:text-violet-hi group-focus-visible:translate-x-1 group-focus-visible:text-violet-hi"
                        >
                          →
                        </span>
                      )}
                    </TransitionLink>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* elsewhere: placeholders stay clickable, visibly marked */}
          <div
            id="contact"
            className="col-span-12 scroll-mt-28 md:col-span-6 lg:col-span-5 lg:col-start-6 xl:col-span-4 xl:col-start-6"
          >
            <h2 id="foot-links" className="mono-label text-mute">
              Elsewhere
            </h2>
            <ul aria-labelledby="foot-links" className="mt-4">
              {socialLinks.map((link) => {
                const proto = scheme(link.href);
                const external = proto === "http" || proto === "https";
                return (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className="group grid min-h-11 grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-x-4 py-2"
                    >
                      <span className="inline-flex items-baseline gap-2 justify-self-start text-lead text-paper">
                        <span className="relative">
                          {link.label}
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-paper transition-transform duration-500 ease-glide group-hover:scale-x-100 group-focus-visible:scale-x-100"
                          />
                        </span>
                        <span
                          aria-hidden="true"
                          className={`inline-block text-mute transition-[transform,color] duration-500 ease-glide group-hover:text-violet-hi group-focus-visible:text-violet-hi ${
                            external
                              ? "group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-focus-visible:-translate-y-0.5 group-focus-visible:translate-x-0.5"
                              : "group-hover:translate-x-1 group-focus-visible:translate-x-1"
                          }`}
                        >
                          {external ? "↗" : "→"}
                        </span>
                      </span>
                      <span className="mono-text min-w-0 break-words text-mute">
                        {link.placeholder ? <Placeholder>{link.display}</Placeholder> : link.display}
                      </span>
                      {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* colophon + back to top, on one centre line from md up */}
          <div className="col-span-12 flex flex-col gap-y-3 md:flex-row md:items-center md:justify-between md:gap-x-10">
            <p className="mono-text max-w-[64ch] text-mute lg:max-w-none">{colophon}</p>
            <a
              href="#top"
              onClick={backToTop}
              className="group mono-label -mx-1 inline-flex min-h-11 shrink-0 items-center gap-2 self-start px-1 text-paper md:self-auto"
            >
              Back to top
              <span
                aria-hidden="true"
                className="transition-transform duration-500 ease-glide group-hover:-translate-y-1 group-focus-visible:-translate-y-1"
              >
                ↑
              </span>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

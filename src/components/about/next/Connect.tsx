"use client";

/**
 * "Open a connection." — the three social links as huge magnetic rows.
 *
 *   01  GitHub ↗                       https · ‹github.com/your-username›
 *   ─────────────────────────────────────────────────────────────────────
 *
 * The whole row is the link (big target, keyboard reachable). Hover / focus
 * draws an underline under the label and nudges the arrow along its own
 * direction; the label itself is magnetic (fine pointers only). Placeholder
 * links stay real links but wear the Placeholder marker. The mono column
 * carries the link's real scheme (https / mailto) and address.
 * Entrance: the hairlines draw once; nothing else moves on its own.
 */
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { next } from "@/content/story";
import { socialLinks } from "@/content/site";
import Magnetic from "@/components/ui/Magnetic";
import Placeholder from "@/components/ui/Placeholder";

function scheme(href: string) {
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(href);
  return m ? m[1].toLowerCase() : "";
}

export default function Connect() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const lines = gsap.utils.toArray<HTMLElement>("[data-conn-line]", el);
      gsap.from(lines, {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 1.6,
        ease: "glide",
        stagger: 0.12,
        scrollTrigger: { trigger: el, start: "top 80%", once: true },
      });
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      data-next-connect=""
      // (no top padding under the sticky staging: the hold above it is the space)
      className="gutter relative pt-[6vh] md:pt-[10vh] motion-safe:[.js_&]:pt-0"
    >
      <div className="frame grid grid-cols-12 gap-x-4 gap-y-10 md:gap-x-6">
        <div className="col-span-12 lg:col-span-4">
          <h3 className="text-statement font-medium">{next.connect}</h3>
        </div>

        <div className="relative col-span-12 lg:col-span-8">
          <span data-conn-line="" aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-line-strong" />
          <ul>
          {socialLinks.map((link, i) => {
            const proto = scheme(link.href);
            const external = proto === "http" || proto === "https";
            return (
              <li key={link.label} className="relative">
                <a
                  href={link.href}
                  {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  // scroll margin: keyboard focus must never land under the closed letterbox
                  className="group flex min-h-[44px] scroll-my-[16vh] flex-col gap-3 py-6 outline-offset-[6px] md:flex-row md:items-center md:justify-between md:gap-8 md:py-8"
                >
                  <span className="flex items-baseline gap-5 md:gap-7">
                    <span aria-hidden="true" className="mono-label tnum w-6 text-mute">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <Magnetic strength={0.22}>
                      <span className="inline-flex items-baseline gap-[0.3em] text-title font-medium">
                        <span className="relative">
                          {link.label}
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 -bottom-[0.06em] h-px origin-left scale-x-0 bg-paper transition-transform duration-500 ease-glide group-hover:scale-x-100 group-focus-visible:scale-x-100"
                          />
                        </span>
                        <span
                          aria-hidden="true"
                          className={`inline-block text-mute transition-[transform,color] duration-500 ease-glide group-hover:text-violet-hi group-focus-visible:text-violet-hi ${
                            external
                              ? "group-hover:translate-x-[0.14em] group-hover:-translate-y-[0.14em] group-focus-visible:translate-x-[0.14em] group-focus-visible:-translate-y-[0.14em]"
                              : "group-hover:translate-x-[0.2em] group-focus-visible:translate-x-[0.2em]"
                          }`}
                        >
                          {external ? "↗" : "→"}
                        </span>
                      </span>
                    </Magnetic>
                  </span>
                  <span className="mono-text min-w-0 break-words pl-11 text-mute md:pl-0 md:text-right">
                    {proto ? (
                      <span aria-hidden="true" className="text-mute">
                        {proto} ·{" "}
                      </span>
                    ) : null}
                    {link.placeholder ? <Placeholder>{link.display}</Placeholder> : link.display}
                    {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
                  </span>
                </a>
                <span data-conn-line="" aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-line" />
              </li>
            );
          })}
          </ul>
        </div>
      </div>
    </div>
  );
}

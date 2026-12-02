"use client";

/**
 * RECORD (#record): the instrument's log, set as a ledger.
 *
 *   03 ───────────────────────────────────────────────────────────── RECORD
 *   On the record.
 *
 *   NO.   METRIC           ENTRY                        CONTEXT / CATEGORY   (lg+)
 *   ═══════════════════════════════════════════════════════════════════════
 *   03.1  1600             LeetCode rating              LeetCode
 *                          A number that only moves…    COMPETITIVE PROGRAMMING
 *   ───────────────────────────────────────────────────────────────────────
 *   03.2  2nd              Second prize, Ashoka…        Ashoka University
 *   …
 *
 * The comparative view: all five entries on the page at once (the /about
 * chapter shows them one at a time, as an odometer). Metrics are set light
 * (300); the row under the pointer takes weight (300 → 650), steps its ground
 * to `panel` and draws a violet tick at its left edge (pure CSS, see
 * LedgerRow). Phones have no hover: the row crossing the middle of the
 * screen takes the same state, like a reading line.
 *
 * Entrance (the section's one move): each row is *written* left → right, a
 * clip-path wipe with a 1px violet write head on its leading edge, staggered
 * when several rows arrive together. 1600 counts up, zero-padded, as its row
 * is written. Then stillness.
 * Reduced motion: rows are simply there; hover still marks a row.
 */
import { useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { ACHIEVEMENTS, recordCopy } from "@/content/achievements";
import SectionHeader from "@/components/ui/SectionHeader";
import LedgerHead from "./record/LedgerHead";
import LedgerRow from "./record/LedgerRow";

/** This section's index on the landing page (SectionHeader + entry numbers). */
const SECTION = "03";
const CLOSED = "inset(0% 100% 0% 0%)";
const OPEN = "inset(0% 0% 0% 0%)";
/** seconds to write one row (a symmetric wipe: the head is seen travelling) */
const WRITE = 1.15;

export default function Record() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      const rows = gsap.utils.toArray<HTMLElement>("[data-ledger-row]", section);
      if (!rows.length) return;

      /* Touch: the entry crossing the middle of the screen is the active one.
         At a boundary two rows share the band; the one more inside it keeps
         the state until it leaves (rects are read only on these rare observer
         callbacks, never per frame). */
      let io: IntersectionObserver | null = null;
      if (window.matchMedia("(hover: none)").matches) {
        const band = new Set<Element>();
        let active: Element | null = null;
        io = new IntersectionObserver(
          (entries) => {
            for (const en of entries) {
              if (en.isIntersecting) band.add(en.target);
              else band.delete(en.target);
            }
            let best: Element | null = null;
            let bestOverlap = -Infinity;
            const top = window.innerHeight * 0.46;
            const bottom = window.innerHeight * 0.54;
            for (const el of band) {
              const r = el.getBoundingClientRect();
              const overlap = Math.min(r.bottom, bottom) - Math.max(r.top, top);
              if (overlap > bestOverlap) {
                bestOverlap = overlap;
                best = el;
              }
            }
            if (best === active) return;
            active?.removeAttribute("data-active");
            best?.setAttribute("data-active", "");
            active = best;
          },
          { rootMargin: "-46% 0px -46% 0px" },
        );
        for (const row of rows) if (row.hasAttribute("data-ledger-item")) io.observe(row);
      }
      const cleanup = () => {
        io?.disconnect();
        for (const row of rows) row.removeAttribute("data-active");
      };

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        for (const row of rows) row.setAttribute("data-revealed", "");
        return cleanup;
      }

      /* Park every row unwritten, then release the FOUC guard. */
      const parts = new Map<Element, { wipe: HTMLElement | null; head: HTMLElement | null }>();
      for (const row of rows) {
        const wipe = row.querySelector<HTMLElement>("[data-ledger-wipe]");
        const head = row.querySelector<HTMLElement>("[data-ledger-scan]");
        parts.set(row, { wipe, head });
        if (wipe) gsap.set(wipe, { clipPath: CLOSED });
        row.setAttribute("data-revealed", "");
      }

      const written = new WeakSet<Element>();
      const write = (row: Element, delay: number, instant: boolean) => {
        if (written.has(row)) return;
        written.add(row);
        const p = parts.get(row);
        if (!p?.wipe) return;
        if (instant) {
          // scrolled past before it was written (fast scroll / deep link): just be there
          gsap.set(p.wipe, { clearProps: "clipPath" });
          return;
        }
        const tl = gsap.timeline({ delay });
        tl.fromTo(
          p.wipe,
          { clipPath: CLOSED },
          { clipPath: OPEN, duration: WRITE, ease: "swift", clearProps: "clipPath" },
          0,
        );
        if (p.head) {
          // same duration + ease as the wipe, so the head sits exactly on its edge
          tl.fromTo(
            p.head,
            { x: 0 },
            { x: () => (row as HTMLElement).clientWidth - 1, duration: WRITE, ease: "swift" },
            0,
          )
            .fromTo(p.head, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.14, ease: "none" }, 0)
            .to(p.head, { autoAlpha: 0, duration: 0.4, ease: "power1.in" }, WRITE - 0.4);
        }
      };

      ScrollTrigger.batch(rows, {
        start: "top 88%",
        interval: 0.1,
        onEnter: (batch) => batch.forEach((row, i) => write(row, i * 0.11, false)),
        onLeave: (batch) => batch.forEach((row) => write(row, 0, true)),
      });

      return cleanup;
    },
    { scope: root },
  );

  return (
    <section id="record" ref={root} aria-labelledby="record-title" className="relative py-28 md:py-40">
      <div className="frame gutter">
        <SectionHeader index={SECTION} label={recordCopy.label} title={recordCopy.title} id="record-title" />

        <div className="mt-14 md:mt-20 lg:mt-24">
          <LedgerHead />
          <ol role="list">
            {ACHIEVEMENTS.map((item, i) => (
              <LedgerRow
                key={item.id}
                item={item}
                no={`${SECTION}.${i + 1}`}
                last={i === ACHIEVEMENTS.length - 1}
              />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

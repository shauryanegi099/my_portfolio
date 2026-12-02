"use client";

/**
 * One entry of the landing ledger (#record).
 *
 *   lg+      03.1 │ 1600          │ LeetCode rating           │ LeetCode
 *                 │               │ A number that only moves… │ COMPETITIVE PROGRAMMING
 *   md       1600                                         03.1
 *            LeetCode rating                  CONTEXT     LeetCode
 *            A number that only moves…        CATEGORY    Competitive programming
 *   phone    the same, stacked: metric + No. / entry / key-value list
 *
 * DOM order is for assistive tech (heading → metric → detail → context,
 * category); the grid places the cells visually. The metric glyph itself is
 * aria-hidden (it counts up) and repeated as text after the heading.
 *
 * States (CSS only, no JS per hover): `group-hover` on fine pointers, and
 * `data-active` (set by Record on touch devices for the row crossing the
 * middle of the screen). Both step the ground to `panel`, draw the violet
 * tick, light the No. and take the metric from 300 to 650 (Host Grotesk is
 * uniwidth, so the weight change never reflows the row).
 *
 * `data-ledger-wipe` is clip-path wiped by Record; `data-ledger-scan` is the
 * 1px write head that rides the wipe's leading edge.
 */
import type { ReactNode } from "react";
import Counter from "@/components/ui/Counter";
import type { Achievement } from "@/content/achievements";

/** Zero-padded while counting (0000 → 1600), so the figure never changes width. */
const padded = (digits: number) => (n: number) => String(Math.round(n)).padStart(digits, "0");

/** Typographic only: hyphenated words (E-Summit, k-nearest) never break at the hyphen. */
function keepHyphens(s: string): ReactNode[] {
  return s.split(/(\S*\w-\w\S*)/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export default function LedgerRow({ item, no, last = false }: { item: Achievement; no: string; last?: boolean }) {
  return (
    <li data-ledger-row="" data-ledger-item="" data-reveal="" className="group relative">
      {/* ground: one tone step up, bleeding a little into the gutter */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-4 inset-y-0 bg-panel opacity-0 transition-opacity duration-500 ease-glide group-hover:opacity-100 group-data-[active]:opacity-100 md:-inset-x-5 lg:-inset-x-6"
      />
      {/* the violet tick at the row's left edge */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-4 top-0 h-full w-0.5 origin-top scale-y-0 bg-violet transition-transform duration-700 ease-glide group-hover:scale-y-100 group-data-[active]:scale-y-100 md:-left-5 lg:-left-6"
      />

      <div
        data-ledger-wipe=""
        className="relative grid grid-cols-12 items-start gap-x-4 gap-y-6 pb-9 pt-7 md:gap-x-6 md:gap-y-8 md:pb-11 md:pt-9 lg:py-10"
      >
        {/* No. — top-right beside the metric below lg, its own column on lg */}
        <span
          aria-hidden="true"
          className="mono-label tnum col-span-3 col-start-10 row-start-1 justify-self-end pt-1 text-mute transition-colors duration-500 group-hover:text-violet-hi group-data-[active]:text-violet-hi lg:col-span-1 lg:col-start-1 lg:justify-self-start lg:pt-0.5"
        >
          {no}
        </span>

        {/* metric: set light, takes weight with attention. Optical margin: the
            glyphs' left bearing (~0.08em at 300, ~0.06em at 650) is pulled back so
            the ink sits on the column edge in both states (a translate, no reflow) */}
        <p
          aria-hidden="true"
          className="col-span-9 col-start-1 row-start-1 -translate-x-[0.08em] whitespace-nowrap text-[length:clamp(4.25rem,25vw,7rem)] font-light leading-[0.8] tracking-[-0.045em] text-paper transition-[font-weight,translate] duration-700 ease-glide group-hover:-translate-x-[0.06em] group-hover:font-[650] group-data-[active]:-translate-x-[0.06em] group-data-[active]:font-[650] md:text-[length:min(15vw,9rem)] lg:col-span-4 lg:col-start-2 lg:text-[length:clamp(6rem,10vw,10.5rem)]"
        >
          {typeof item.count === "number" ? (
            <Counter to={item.count} format={padded(item.metric.length)} start="top 80%" />
          ) : (
            item.metric
          )}
        </p>

        {/* entry */}
        <div className="col-span-12 row-start-2 md:col-span-7 lg:col-span-4 lg:col-start-6 lg:row-start-1">
          <h3 className="text-title font-medium text-balance-safe">{keepHyphens(item.title)}</h3>
          <p className="sr-only">Metric: {item.metric}.</p>
          <p className="mt-4 max-w-[40ch] text-base leading-relaxed text-pretty text-fog md:mt-5">
            {keepHyphens(item.detail)}
          </p>
        </div>

        {/* context + category: a key/value list below lg, a ledger column on lg */}
        <dl className="col-span-12 row-start-3 flex flex-col gap-1.5 md:col-span-5 md:col-start-8 md:row-start-2 lg:col-span-3 lg:col-start-10 lg:row-start-1 lg:gap-2 lg:pt-1">
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-4 lg:block">
            <dt className="mono-label text-mute lg:sr-only">Context</dt>
            <dd className="mono-text break-words text-paper">{item.context}</dd>
          </div>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-4 lg:block">
            <dt className="mono-label text-mute lg:sr-only">Category</dt>
            <dd className="mono-label break-words text-mute">{item.category}</dd>
          </div>
        </dl>

        {/* the single hairline between rows (written with the row); the last one
            closes the table with the same strong rule that opens it */}
        <span
          aria-hidden="true"
          className={`absolute inset-x-0 bottom-0 h-px ${last ? "bg-line-strong" : "bg-line"}`}
        />
      </div>

      {/* write head: rides the wipe's leading edge, then fades */}
      <span
        aria-hidden="true"
        data-ledger-scan=""
        className="pointer-events-none absolute inset-y-0 left-0 w-px bg-violet-hi opacity-0"
      />
    </li>
  );
}

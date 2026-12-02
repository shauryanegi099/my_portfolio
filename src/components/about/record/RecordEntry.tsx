"use client";

/**
 * One achievement in Chapter 04.
 *
 * Desktop (>= lg): the right-hand column of the sticky split. Only title,
 * context and detail are visible; the index/category head and the metric are
 * kept for assistive tech (sr-only) because the sticky glyph panel that shows
 * them is aria-hidden.
 * Tablet: a 12-col row, metric left (5/12), text right (7/12).
 * Phone: stacked, metric large above the text.
 */
import type { Achievement } from "@/content/achievements";
import MetricCells from "./MetricCells";

export default function RecordEntry({
  item,
  index,
  chapterIndex,
}: {
  item: Achievement;
  index: number;
  chapterIndex: string;
}) {
  return (
    <li
      data-rec-item={index}
      className="@container relative grid grid-cols-12 gap-x-4 py-14 md:gap-x-6 md:py-20 lg:flex lg:min-h-[55vh] lg:flex-col lg:justify-center lg:py-0"
    >
      {/* index + category (visible below lg; sr-only on desktop) */}
      <div className="col-span-12 mb-8 flex items-center gap-4 md:mb-10 lg:sr-only">
        <span className="mono-label tnum text-paper">
          {chapterIndex}.{index + 1}
        </span>
        <span data-rec-rule="" aria-hidden="true" className="h-px flex-1 origin-left bg-line-strong" />
        <span className="mono-label text-mute">{item.category}</span>
      </div>

      {/* metric (visible below lg; sr-only on desktop where the panel shows it) */}
      <p className="col-span-12 mb-7 md:col-span-5 md:mb-0 lg:sr-only">
        <span className="sr-only">{item.metric}</span>
        <span
          aria-hidden="true"
          data-rec-metric=""
          data-optical={Array.from(item.metric)[0]}
          className="tnum block h-[0.8em] overflow-clip leading-[0.8] tracking-[-0.045em] text-paper [font-size:calc(100cqw/3.05)] md:[font-size:13.4cqw]"
          style={{ fontWeight: 600 }}
        >
          <span className="whitespace-nowrap">
            <MetricCells item={item} />
          </span>
        </span>
      </p>

      <div className="col-span-12 md:col-span-7 md:self-end lg:max-w-[34rem] lg:self-stretch">
        <h3 className="text-title font-medium text-balance-safe">{item.title}</h3>
        <p className="mono-label mt-4 text-mute md:mt-5">{item.context}</p>
        <p className="mt-5 max-w-[36ch] text-lead text-fog md:mt-6">{item.detail}</p>
      </div>
    </li>
  );
}

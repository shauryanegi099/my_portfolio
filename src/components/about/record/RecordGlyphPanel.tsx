"use client";

/**
 * Desktop left column of Chapter 04: a sticky, full-height panel holding the
 * active achievement's metric as one enormous glyph.
 *
 *   1600                                   <- all five metrics stacked in one
 *                                             one-line mask; the odometer rolls
 *   ─────────────────────────────────────     cells in / out (see roll.ts)
 *   COMPETITIVE PROGRAMMING        01 / 05
 *
 * Purely visual (aria-hidden): every metric is also inside its list item for
 * assistive tech. The parent chapter drives all motion; this file is markup.
 *
 * Size: the panel is a size container, the glyph is fitted so the widest
 * metric ("1600" = 2.42em in Host Grotesk at -0.045em) fills ~90% of it.
 */
import type { Achievement } from "@/content/achievements";
import MetricCells from "./MetricCells";

export default function RecordGlyphPanel({ items }: { items: Achievement[] }) {
  const total = String(items.length).padStart(2, "0");
  return (
    <div
      aria-hidden="true"
      data-rec-panel=""
      className="@container sticky top-0 flex h-[100svh] flex-col justify-center pb-[4vh]"
    >
      <div
        data-glyph-mask=""
        className="relative overflow-clip leading-[0.8] tracking-[-0.045em] text-paper"
        style={{ fontSize: "calc(100cqw / 2.68)", height: "0.8em" }}
      >
        {items.map((a, i) => (
          <span
            key={a.id}
            data-glyph={i}
            data-optical={Array.from(a.metric)[0]}
            className="tnum absolute left-0 top-0 whitespace-nowrap"
            style={{ fontWeight: 300, visibility: i === 0 ? undefined : "hidden" }}
          >
            <MetricCells item={a} counterStart="top 78%" layer />
          </span>
        ))}
      </div>

      <div className="mt-[4.5vh]">
        <span data-glyph-rule="" className="block h-px w-full origin-left bg-line-strong" />
        <div data-glyph-meta="" className="mt-4 flex items-center justify-between gap-6">
          <span data-glyph-cat="" className="mono-label text-fog">
            {items[0]?.category}
          </span>
          <span className="mono-label tnum flex items-center text-dim">
            <span className="text-paper">0</span>
            <span className="relative inline-block h-[1.45em] overflow-clip text-paper">
              {/* sizing ghost: one digit wide, one line tall */}
              <span className="invisible">0</span>
              {items.map((a, i) => (
                <span
                  key={a.id}
                  data-idx-digit={i}
                  className="absolute left-0 top-0 inline-block"
                  style={{ visibility: i === 0 ? undefined : "hidden" }}
                >
                  {(i + 1) % 10}
                </span>
              ))}
            </span>
            <span className="ml-[0.6em]">/ {total}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

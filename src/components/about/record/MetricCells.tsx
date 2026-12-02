"use client";

/**
 * The cells of one achievement metric. Each character is its own inline-block
 * cell so the odometer can roll them with a stagger. A numeric metric (1600)
 * is a single cell wrapping the shared <Counter>, which owns its count-up.
 */
import Counter from "@/components/ui/Counter";
import type { Achievement } from "@/content/achievements";
import { metricChars, padTo } from "./roll";

export default function MetricCells({
  item,
  counterStart = "top 85%",
  layer = false,
}: {
  item: Achievement;
  /** ScrollTrigger start for the count-up (numeric metrics only). */
  counterStart?: string;
  /** promote cells to their own layer (only where they roll repeatedly) */
  layer?: boolean;
}) {
  const cls = `inline-block${layer ? " will-change-transform" : ""}`;
  if (typeof item.count === "number") {
    return (
      <span data-cell="" className={cls}>
        <Counter to={item.count} start={counterStart} format={padTo(item.count)} />
      </span>
    );
  }
  return (
    <>
      {metricChars(item.metric).map((ch, i) => (
        <span key={`${item.id}-${i}`} data-cell="" className={cls}>
          {ch}
        </span>
      ))}
    </>
  );
}

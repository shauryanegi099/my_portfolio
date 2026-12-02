/**
 * Odometer helpers for the Record chapter.
 *
 * A "cell" is one inline-block glyph (a character, or the whole <Counter>)
 * living inside a mask (overflow: clip) whose height is exactly one line box.
 * Rolling moves cells on yPercent only (compositor-friendly):
 *
 *   dir  1 (scrolling down): old cells leave upward, new cells rise from below
 *   dir -1 (scrolling up)  : old cells drop out downward, new ones fall in from above
 *
 * Every call overwrites in-flight tweens on the same cells, so flicking back
 * and forth across a boundary never queues or stutters.
 */
import { gsap } from "@/lib/gsap";

export type RollDir = 1 | -1;

/** yPercent that parks a cell fully outside its one-line mask. */
export const OFF = 112;

/** Park cells outside the mask on one side (1 = below, -1 = above). */
export function parkCells(cells: Element[], side: RollDir = 1) {
  if (cells.length) gsap.set(cells, { yPercent: OFF * side });
}

/** Old value leaves: a fast flick out of the mask. */
export function rollOut(cells: Element[], dir: RollDir) {
  if (!cells.length) return;
  gsap.to(cells, {
    yPercent: -OFF * dir,
    duration: 0.7,
    ease: "glide",
    stagger: { each: 0.035, from: dir > 0 ? "start" : "end" },
    overwrite: true,
  });
}

/** New value arrives: fast attack, long settle, cascading in reading order. */
export function rollIn(cells: Element[], dir: RollDir, delay = 0.05) {
  if (!cells.length) return;
  const from = OFF * dir;
  for (const c of cells) {
    const y = Number(gsap.getProperty(c, "yPercent")) || 0;
    // Parked (or still leaving) on the wrong side: move it to the entry side first.
    if (Math.abs(y) > 1 && Math.sign(y) !== Math.sign(from)) gsap.set(c, { yPercent: from });
  }
  gsap.to(cells, {
    yPercent: 0,
    duration: 1.1,
    ease: "glide",
    delay,
    stagger: { each: 0.05, from: dir > 0 ? "start" : "end" },
    overwrite: true,
  });
}

/**
 * Optical margin alignment for display glyphs: at ~280px a letter's left side
 * bearing is ~17px, enough to visibly break the left edge shared with the
 * hairline / labels below. Elements carry `data-optical="<first char>"`; we
 * measure that character's ink offset (at the final weight) and pull the
 * element left by it, in em so it holds at every size.
 */
export function alignOptically(scope: Element, weight = 600) {
  const els = Array.from(scope.querySelectorAll<HTMLElement>("[data-optical]"));
  if (!els.length) return;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return;
  const SIZE = 200;
  for (const el of els) {
    const ch = el.dataset.optical;
    if (!ch) continue;
    ctx.font = `${weight} ${SIZE}px ${getComputedStyle(el).fontFamily}`;
    const m = ctx.measureText(ch);
    // actualBoundingBoxLeft is negative when the ink starts right of the origin
    const bearing = -m.actualBoundingBoxLeft / SIZE;
    if (Number.isFinite(bearing) && Math.abs(bearing) < 0.25) {
      el.style.marginLeft = `${(-bearing).toFixed(4)}em`;
    }
  }
}

/** Split a metric into per-character cells (React keys stay stable). */
export function metricChars(metric: string): string[] {
  return Array.from(metric);
}

/** Zero-padded count format so the Counter keeps a constant width while counting. */
export function padTo(target: number) {
  const len = String(target).length;
  return (n: number) => String(Math.round(n)).padStart(len, "0");
}

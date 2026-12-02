/**
 * <Scrim> keeps small copy legible over the particle film without boxing it:
 * a solid void background that hugs each LINE of text (box-decoration-break:
 * clone), so the film stays visible between and around lines. Over dark film
 * it is invisible; over busy film it simply removes the particles behind the
 * letters. Solid colour at partial opacity, never a gradient or blur.
 *
 * Inline element: wrap the text inside a block (p, div). The parent should
 * pull itself left by the same padding to keep the text edge on the grid:
 *   <p className="-ml-[0.3em]"><Scrim>...</Scrim></p>
 *
 * `flush` drops the vertical padding for statement-size type set tight
 * (line-height < ~1.4): a later line's mask would otherwise paint over the
 * descenders of the line above. Pair it with a line-height of at least 1.25
 * (Host Grotesk's content box is 1.33em tall, its descenders 0.23em deep).
 *
 * Tones are set against the brightest film that passes behind copy (the
 * Monte Carlo paths and the distribution plume, which cross the text column
 * on phones):
 *   soft  body copy in fog / paper
 *   firm  small mono captions, notes and labels in mute / dim
 */
import type { ReactNode } from "react";

const TONE = {
  soft: "bg-void/80",
  firm: "bg-void/90",
} as const;

export default function Scrim({
  children,
  tone = "soft",
  flush = false,
  className = "",
}: {
  children: ReactNode;
  tone?: keyof typeof TONE;
  flush?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`${TONE[tone]} px-[0.3em] ${flush ? "py-0" : "py-[0.14em]"} [-webkit-box-decoration-break:clone] [box-decoration-break:clone] ${className}`}
    >
      {children}
    </span>
  );
}

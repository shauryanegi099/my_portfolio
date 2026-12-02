/**
 * Category glyph, the shape language of FIG. 2 in HTML contexts (legend,
 * list): solid / open square, solid / open diamond. Inherits currentColor.
 */
import type { SkillCategory } from "@/content/skills";
import { GLYPH } from "./model";

export default function Glyph({ cat, className = "" }: { cat: SkillCategory; className?: string }) {
  const g = GLYPH[cat];
  const paint = g.open
    ? { fill: "none", stroke: "currentColor", strokeWidth: 1 }
    : { fill: "currentColor", stroke: "currentColor", strokeWidth: 1 };
  return (
    <svg aria-hidden="true" width="9" height="9" viewBox="-4.5 -4.5 9 9" className={`shrink-0 overflow-visible ${className}`}>
      {g.diamond ? (
        <rect x={-2.75} y={-2.75} width={5.5} height={5.5} transform="rotate(45)" {...paint} />
      ) : (
        <rect x={-3} y={-3} width={6} height={6} {...paint} />
      )}
    </svg>
  );
}

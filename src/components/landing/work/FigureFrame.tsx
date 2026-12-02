/**
 * Instrument-frame chrome shared by the Work figures (DESIGN §2.3):
 * four 8px corner ticks around the panel, and the mono caption underneath
 * (`FIG. N · description` + an interaction hint per pointer type).
 */
import type { ReactNode } from "react";

/** Four 8px L-shaped corner ticks in line-strong. Parent must be `relative`. */
export function Ticks() {
  const base = "pointer-events-none absolute z-10 h-2 w-2 border-line-strong";
  return (
    <>
      <span aria-hidden="true" className={`${base} left-0 top-0 border-l border-t`} />
      <span aria-hidden="true" className={`${base} right-0 top-0 border-r border-t`} />
      <span aria-hidden="true" className={`${base} bottom-0 left-0 border-b border-l`} />
      <span aria-hidden="true" className={`${base} bottom-0 right-0 border-b border-r`} />
    </>
  );
}

export function FigCaption({
  title,
  caption,
  hint,
  touchHint,
  id,
  children,
}: {
  /** "Fig. 3" (rendered as a mono label) */
  title: string;
  caption: string;
  /** interaction hint for mouse / trackpad */
  hint?: string;
  /** interaction hint for touch screens */
  touchHint?: string;
  id?: string;
  children?: ReactNode;
}) {
  return (
    <figcaption id={id} className="mt-3.5 max-w-[68ch] font-mono text-meta tracking-[0.01em] text-mute">
      <span className="mono-label text-paper">{title}</span>
      <span aria-hidden="true" className="px-2 text-dim">
        ·
      </span>
      {caption}
      {hint && <span className="text-dim pointer-coarse:hidden"> {hint}</span>}
      {touchHint && <span className="hidden text-dim pointer-coarse:inline"> {touchHint}</span>}
      {children}
    </figcaption>
  );
}

"use client";

/**
 * Tiny in-figure controls for the Chapter 02 plates: a readout block (top
 * left, values written imperatively by the visualization) and text buttons
 * (top right). Real <button>s, ≥ 44px tall hit areas, no chrome.
 */
import type { ReactNode } from "react";

export function PlateReadout({ children }: { children: ReactNode }) {
  return (
    <div className="mono-text tnum pointer-events-none absolute left-3 top-2.5 flex flex-col gap-0.5 text-mute md:left-4 md:top-3.5">
      {children}
    </div>
  );
}

export function PlateActions({ children }: { children: ReactNode }) {
  return <div className="absolute right-0 top-0 z-10 flex items-start md:right-1 md:top-0.5">{children}</div>;
}

export function PlateButton({
  onClick,
  children,
  glyph,
  label,
}: {
  onClick: () => void;
  children: ReactNode;
  glyph?: string;
  /** accessible name when the visible text is terse */
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="mono-label group flex min-h-11 items-center gap-1.5 px-3 text-mute transition-colors duration-300 hover:text-paper focus-visible:text-paper"
    >
      {glyph && (
        <span aria-hidden="true" className="text-dim transition-colors duration-300 group-hover:text-violet-hi">
          {glyph}
        </span>
      )}
      {children}
    </button>
  );
}

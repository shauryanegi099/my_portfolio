/**
 * Visible marker for content the owner still has to provide.
 * Styled to look deliberate, but impossible to mistake for real content.
 *
 *   <Placeholder>add your role</Placeholder>   →  ‹add your role›
 *
 * Source of truth for every placeholder: src/content/*.ts
 */
import type { ReactNode } from "react";

export default function Placeholder({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-baseline gap-[0.15em] border-b border-dashed border-violet/60 font-mono text-[0.82em] tracking-normal text-violet-hi ${className}`}
      title="Placeholder: replace in src/content"
      data-placeholder=""
    >
      <span aria-hidden="true">‹</span>
      {children}
      <span aria-hidden="true">›</span>
    </span>
  );
}

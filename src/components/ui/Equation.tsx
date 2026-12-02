"use client";

/**
 * Typeset mathematics, pre-rendered on the server by KaTeX.
 *
 *   <Equation name="gbm" />                       inline, inherits font-size/colour
 *   <Equation name="gravity" className="text-3xl text-paper" />
 *
 * Keys live in src/content/equations.ts. The rendered HTML is provided by
 * <EquationsProvider> in the root layout.
 */
import { createContext, useContext, type ReactNode } from "react";
import type { EquationKey } from "@/content/equations";

type Rendered = Record<EquationKey, string>;

const EquationsContext = createContext<Rendered | null>(null);

export function EquationsProvider({ value, children }: { value: Rendered; children: ReactNode }) {
  return <EquationsContext.Provider value={value}>{children}</EquationsContext.Provider>;
}

export function useEquationHtml(name: EquationKey): string {
  const ctx = useContext(EquationsContext);
  return ctx?.[name] ?? "";
}

export function Equation({
  name,
  className,
  as: Tag = "span",
}: {
  name: EquationKey;
  className?: string;
  as?: "span" | "div" | "figure";
}) {
  const html = useEquationHtml(name);
  return <Tag className={className} data-eq={name} dangerouslySetInnerHTML={{ __html: html }} />;
}

import "server-only";
import katex from "katex";
import { EQUATIONS, type EquationKey } from "@/content/equations";

export type RenderedEquations = Record<EquationKey, string>;

let cache: RenderedEquations | null = null;

/**
 * Render every equation in content/equations.ts to HTML (+ MathML for screen
 * readers) once, on the server. KaTeX never ships to the client.
 */
export function renderEquations(): RenderedEquations {
  if (cache) return cache;
  const out = {} as RenderedEquations;
  for (const key of Object.keys(EQUATIONS) as EquationKey[]) {
    out[key] = katex.renderToString(EQUATIONS[key], {
      throwOnError: false,
      displayMode: false,
      output: "htmlAndMathml",
      strict: "ignore",
    });
  }
  cache = out;
  return out;
}

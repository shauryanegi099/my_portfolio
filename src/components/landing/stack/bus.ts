/**
 * A tiny imperative channel between the Stack list and the skill graph, so
 * cross-highlighting and the live BFS depths never go through React state
 * (one hover must not re-render seventeen list items and an SVG).
 *
 *   list hover / graph hover / keyboard focus → setHighlight()
 *   graph BFS, level by level                 → setDepths()
 *
 * Both sides subscribe and write their own DOM.
 */
import type { SkillCategory } from "@/content/skills";

export type Highlight = { kind: "node"; i: number } | { kind: "cat"; cat: SkillCategory } | null;

/** per node index: BFS depth reached so far, -1 = not (yet) visited */
export type Depths = ReadonlyArray<number>;

type Listener<T> = (value: T) => void;

export type StackBus = {
  highlight: () => Highlight;
  setHighlight: (h: Highlight) => void;
  onHighlight: (fn: Listener<Highlight>) => () => void;
  depths: () => Depths | null;
  setDepths: (d: Depths | null) => void;
  onDepths: (fn: Listener<Depths | null>) => () => void;
};

const same = (a: Highlight, b: Highlight) =>
  a === b ||
  (!!a &&
    !!b &&
    a.kind === b.kind &&
    (a.kind === "node" ? a.i === (b as { i: number }).i : a.cat === (b as { cat: SkillCategory }).cat));

export function createStackBus(): StackBus {
  let hl: Highlight = null;
  let depths: Depths | null = null;
  const hlFns = new Set<Listener<Highlight>>();
  const depthFns = new Set<Listener<Depths | null>>();
  return {
    highlight: () => hl,
    setHighlight: (h) => {
      if (same(h, hl)) return;
      hl = h;
      hlFns.forEach((fn) => fn(h));
    },
    onHighlight: (fn) => {
      hlFns.add(fn);
      return () => {
        hlFns.delete(fn);
      };
    },
    depths: () => depths,
    setDepths: (d) => {
      depths = d;
      depthFns.forEach((fn) => fn(d));
    },
    onDepths: (fn) => {
      depthFns.add(fn);
      return () => {
        depthFns.delete(fn);
      };
    },
  };
}

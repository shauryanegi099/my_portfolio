/**
 * The skill graph as data: nodes, edges and lookups derived once from
 * src/content/skills.ts (visible skills only; `confirmed: false` never
 * appears), plus the breadth-first search the figure animates.
 *
 * Pure module (no DOM). Indices follow SKILLS order, which is grouped by
 * category: that is also the keyboard order of the figure.
 */
import {
  SKILLS,
  SKILL_CATEGORIES,
  SKILL_CATEGORY_ORDER,
  SKILL_EDGES,
  skillAdjacency,
  type SkillCategory,
} from "@/content/skills";

export type GraphNode = {
  i: number;
  id: string;
  label: string;
  /** compact label for narrow figures */
  short: string;
  /** identifier-style token for the mono readout: `next.js`, `dsa`, `linalg` */
  token: string;
  cat: SkillCategory;
  /** index into SKILL_CATEGORY_ORDER (cluster anchor) */
  group: number;
};

/** One word labels read well lowercased (`next.js`); multi-word ones use the id (`linalg`). */
const tokenFor = (label: string, id: string) => (/\s/.test(label) ? id : label.toLowerCase());

export const NODES: GraphNode[] = SKILLS.map((s, i) => ({
  i,
  id: s.id,
  label: s.label,
  short: s.short ?? s.label,
  token: tokenFor(s.label, s.id),
  cat: s.category,
  group: SKILL_CATEGORY_ORDER.indexOf(s.category),
}));

export const N = NODES.length;
export const INDEX = new Map(NODES.map((n) => [n.id, n.i]));

/** undirected edges as index pairs, in SKILL_EDGES order */
export const EDGES: [number, number][] = SKILL_EDGES.map(([a, b]) => [INDEX.get(a)!, INDEX.get(b)!]);
export const E = EDGES.length;

const edgeKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const EDGE_AT = new Map(EDGES.map(([a, b], k) => [edgeKey(a, b), k]));
export const edgeBetween = (a: number, b: number) => EDGE_AT.get(edgeKey(a, b)) ?? -1;

/** neighbour indices per node, in skillAdjacency() order (the BFS order) */
const ADJ_IDS = skillAdjacency();
export const NEIGHBOURS: number[][] = NODES.map((n) => (ADJ_IDS.get(n.id) ?? []).map((id) => INDEX.get(id)!));
/** incident edge indices per node */
export const INCIDENT: number[][] = NODES.map((n) => NEIGHBOURS[n.i].map((j) => edgeBetween(n.i, j)));

export type CategoryInfo = {
  cat: SkillCategory;
  code: string;
  label: string;
  note: string;
  nodes: number[];
  /** edges with both ends inside the category */
  internal: number[];
};

export const CATEGORIES: CategoryInfo[] = SKILL_CATEGORY_ORDER.map((cat) => {
  const nodes = NODES.filter((n) => n.cat === cat).map((n) => n.i);
  const set = new Set(nodes);
  return {
    cat,
    ...SKILL_CATEGORIES[cat],
    nodes,
    internal: EDGES.flatMap(([a, b], k) => (set.has(a) && set.has(b) ? [k] : [])),
  };
});
export const CATEGORY = new Map(CATEGORIES.map((c) => [c.cat, c]));

/** Shape language: categories differ by form (square / diamond, solid / open), never by colour. */
export const GLYPH: Record<SkillCategory, { diamond: boolean; open: boolean }> = {
  languages: { diamond: false, open: false },
  web: { diamond: false, open: true },
  cs: { diamond: true, open: false },
  math: { diamond: true, open: true },
};

/** The most connected node (ties: first in content order). The figure boots from it. */
export const HUB = NODES.reduce((best, n) => (NEIGHBOURS[n.i].length > NEIGHBOURS[best].length ? n.i : best), 0);

export type BfsResult = {
  src: number;
  /** node indices per depth */
  levels: number[][];
  /** visit order */
  order: number[];
  /** depth per node (-1: unreachable) */
  depth: number[];
  /** BFS-tree parent per node (-1: source / unreachable) */
  parent: number[];
  /** tree edge index that discovered each node (-1: source / unreachable) */
  via: number[];
};

/** A real breadth-first search over skillAdjacency(), FIFO queue, first discovery wins. */
export function bfs(src: number): BfsResult {
  const depth = new Array<number>(N).fill(-1);
  const parent = new Array<number>(N).fill(-1);
  const via = new Array<number>(N).fill(-1);
  const order: number[] = [src];
  const levels: number[][] = [[src]];
  const queue: number[] = [src];
  depth[src] = 0;
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    for (const v of NEIGHBOURS[u]) {
      if (depth[v] !== -1) continue;
      depth[v] = depth[u] + 1;
      parent[v] = u;
      via[v] = edgeBetween(u, v);
      order.push(v);
      queue.push(v);
      (levels[depth[v]] ??= []).push(v);
    }
  }
  return { src, levels, order, depth, parent, via };
}

/** Characters in a full traversal readout: every token, one 3-char separator between each. */
export const TRACE_CHARS = NODES.reduce((s, n) => s + n.token.length, 0) + (N - 1) * 3;

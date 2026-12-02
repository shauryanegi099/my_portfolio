/**
 * SKILLS INVENTORY
 * ----------------------------------------------------------------------------
 * This is a proposed inventory, NOT a proficiency claim. The site never shows
 * percentages, bars or levels.
 *
 * `confirmed: false` items are hidden everywhere. Flip to `true` to show them.
 * (C++ is hidden until confirmed by the owner.)
 *
 * EDGES connect subjects that build on, or lean on, each other in general.
 * They describe the subjects themselves, not any project's tech stack.
 */

export type SkillCategory = "languages" | "web" | "cs" | "math";

export type Skill = {
  id: string;
  label: string;
  /** compact label for dense views (graph nodes on phones) */
  short?: string;
  category: SkillCategory;
  confirmed: boolean;
};

export const SKILL_CATEGORIES: Record<
  SkillCategory,
  { label: string; code: string; note: string }
> = {
  languages: { label: "Programming", code: "LANG", note: "The languages I think in." },
  web: { label: "Web development", code: "WEB", note: "How ideas reach a browser." },
  cs: { label: "Computer science", code: "CS", note: "The part that doesn't go out of date." },
  math: {
    label: "Mathematics & intelligence",
    code: "MATH",
    note: "The layer underneath everything else.",
  },
};

export const SKILL_CATEGORY_ORDER: SkillCategory[] = ["languages", "web", "cs", "math"];

const ALL_SKILLS: Skill[] = [
  // Programming
  { id: "python", label: "Python", category: "languages", confirmed: true },
  { id: "javascript", label: "JavaScript", short: "JS", category: "languages", confirmed: true },
  { id: "typescript", label: "TypeScript", short: "TS", category: "languages", confirmed: true },
  // Confirmed by the owner's C++20 limit-order-book repository
  { id: "cpp", label: "C++", category: "languages", confirmed: true },

  // Web development
  { id: "react", label: "React", category: "web", confirmed: true },
  { id: "nextjs", label: "Next.js", category: "web", confirmed: true },
  { id: "nodejs", label: "Node.js", category: "web", confirmed: true },
  { id: "express", label: "Express", category: "web", confirmed: true },
  { id: "tailwind", label: "Tailwind CSS", short: "Tailwind", category: "web", confirmed: true },

  // Computer science
  { id: "dsa", label: "Data structures & algorithms", short: "DSA", category: "cs", confirmed: true },
  { id: "graphs", label: "Graph algorithms", short: "Graphs", category: "cs", confirmed: true },
  { id: "dp", label: "Dynamic programming", short: "DP", category: "cs", confirmed: true },
  { id: "backtracking", label: "Backtracking", category: "cs", confirmed: true },
  { id: "oop", label: "Object-oriented programming", short: "OOP", category: "cs", confirmed: true },

  // Mathematics & intelligence
  { id: "linalg", label: "Linear algebra", short: "Lin. alg.", category: "math", confirmed: true },
  { id: "probstats", label: "Probability & statistics", short: "Prob. & stats", category: "math", confirmed: true },
  { id: "ml", label: "Machine learning", short: "ML", category: "math", confirmed: true },
  { id: "quant", label: "Quantitative finance", short: "Quant", category: "math", confirmed: true },
];

/** Visible skills only (confirmed). Use this everywhere. */
export const SKILLS: Skill[] = ALL_SKILLS.filter((s) => s.confirmed);

const RAW_EDGES: [string, string][] = [
  // languages <-> web
  ["typescript", "javascript"],
  ["react", "javascript"],
  ["nodejs", "javascript"],
  ["nextjs", "react"],
  ["nextjs", "nodejs"],
  ["express", "nodejs"],
  ["tailwind", "react"],
  // languages <-> computer science
  ["dsa", "javascript"],
  ["dsa", "python"],
  ["oop", "typescript"],
  ["oop", "python"],
  ["dsa", "cpp"],
  ["oop", "cpp"],
  // computer science internal
  ["graphs", "dsa"],
  ["dp", "dsa"],
  ["backtracking", "dsa"],
  ["backtracking", "graphs"],
  // computer science <-> mathematics
  ["graphs", "linalg"], // adjacency matrices, spectral methods
  ["dp", "probstats"], // Markov decision processes, Viterbi
  // mathematics & intelligence
  ["ml", "linalg"],
  ["ml", "probstats"],
  ["quant", "probstats"],
  ["quant", "ml"],
  // languages <-> intelligence
  ["ml", "python"],
  ["quant", "python"],
  ["quant", "cpp"], // matching engines, low-latency systems
];

const visible = new Set(SKILLS.map((s) => s.id));

/** Undirected edges between visible skills. */
export const SKILL_EDGES: [string, string][] = RAW_EDGES.filter(
  ([a, b]) => visible.has(a) && visible.has(b),
);

/** Adjacency list (undirected), handy for BFS. */
export function skillAdjacency(): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const s of SKILLS) adj.set(s.id, []);
  for (const [a, b] of SKILL_EDGES) {
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  return adj;
}

export const skillsCopy = {
  label: "Stack",
  title: "Everything is a graph.",
  intro:
    "Languages, frameworks and the mathematics underneath, wired together by what leans on what. Click any node to run a breadth-first search from it.",
  note: "An inventory, not a scoreboard.",
  edgeLegend: "Edges join subjects that build on each other.",
} as const;

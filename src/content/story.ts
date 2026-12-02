/**
 * ABOUT PAGE COPY (route: /about)
 * "The human behind the code": a cinematic story in an opening + 5 chapters.
 *
 * Voice: short, intelligent, character-driven. Confident, not arrogant.
 * Never invent dates, numbers, clients, tools or results.
 */

import type { EquationKey } from "./equations";

export const opening = {
  lines: [
    "Before I knew what I was building,",
    "I knew I wanted to understand how things worked.",
  ],
  tag: "The story of a builder.",
  /** Tiny hint shown after the opening plays */
  hint: "Scroll to begin",
} as const;

export type ChapterMeta = {
  id: string; // DOM id of the chapter <section>
  index: string; // "01"
  label: string; // "The beginning"
  title: string; // the h2
};

export const chapters: ChapterMeta[] = [
  { id: "ch-beginning", index: "01", label: "The beginning", title: "Class 6. One computer. Endless curiosity." },
  {
    id: "ch-thinking",
    index: "02",
    label: "The way I think",
    title: "I don't just want to use things. I want to understand them.",
  },
  { id: "ch-building", index: "03", label: "Building things", title: "Thinking is interesting. Building is better." },
  { id: "ch-record", index: "04", label: "The achievements", title: "Proof of work." },
  { id: "ch-next", index: "05", label: "What's next?", title: "The system is still running." },
];

/* ------------------------------------------------------------------------ */
/* CHAPTER 01: THE BEGINNING                                                */
/* ------------------------------------------------------------------------ */
export const beginning = {
  body: [
    "One computer, and the discovery that a machine does exactly what you tell it to. Not what you mean. What you tell it.",
    "That gap between intent and instruction turned into an obsession. Everything since has been the same question, asked at a bigger scale.",
  ],
  /** The evolution timeline: from one terminal to a working system. No dates. */
  stages: [
    {
      key: "t0",
      marker: "t₀",
      label: "Class 6",
      title: "First program",
      caption: "A blinking cursor. The machine answers back.",
    },
    {
      key: "t1",
      marker: "t₁",
      label: "Algorithms",
      title: "Problems become puzzles",
      caption: "Puzzles become algorithms. Algorithms become a habit.",
    },
    {
      key: "t2",
      marker: "t₂",
      label: "Starscale",
      title: "Code meets clients",
      caption: "Building real products for real people.",
    },
    {
      key: "t3",
      marker: "t₃",
      label: "Lazybull",
      title: "Systems",
      caption: "Markets, mathematics and machines, in one system.",
    },
  ],
  /** What the retro terminal types at t₀ (illustrative, language-agnostic) */
  firstSession: ["> hello, world", "hello, world", "> why does that work?"],
} as const;

/* ------------------------------------------------------------------------ */
/* CHAPTER 02: THE WAY I THINK                                              */
/* ------------------------------------------------------------------------ */
export type PlateKey = "algorithms" | "mathematics" | "physics" | "learning" | "quant";

export type Plate = {
  key: PlateKey;
  label: string;
  statement: string;
  body: string;
  equation: EquationKey;
  hint: string;
  figure: string;
};

export const thinking = {
  intro:
    "You can use almost anything without understanding it. I've never been able to. So I keep going down a layer: from the framework to the language, from the model to the matrix, from the price chart to the process that draws it.",
  plates: [
    {
      key: "algorithms",
      label: "Algorithms",
      statement: "Every problem is a graph if you look long enough.",
      body: "Breadth-first search feels like a superpower: start anywhere, and the whole structure reveals itself one layer at a time.",
      equation: "bfs",
      hint: "Move to set the source. Click to drop a wall.",
      figure: "Breadth-first wavefront on a grid",
    },
    {
      key: "mathematics",
      label: "Mathematics",
      statement: "Every system has a shape. Mathematics lets you see it.",
      body: "A surface is a function you can walk on. Change one term and the whole landscape moves, which is roughly how it feels to change one assumption in a model.",
      equation: "surface",
      hint: "Drag to rotate. The function keeps changing.",
      figure: "z = f(x, y), morphing between four functions",
    },
    {
      key: "physics",
      label: "Physics",
      statement: "Simple rules. Complicated consequences.",
      body: "Gravity fits in one line, and it still produces orbits, slingshots and chaos. I like systems like that: the rules are small, the behaviour isn't.",
      equation: "gravity",
      hint: "Your cursor is a mass. Pull the orbits around.",
      figure: "N-body gravitational simulation",
    },
    {
      key: "learning",
      label: "Machine learning",
      statement: "Intelligence can start with one question: who are your neighbours?",
      body: "k-nearest neighbours labels a point by asking the examples closest to it. It's the idea behind the KNN project that took second prize at Ashoka University, and a reminder that simple models, understood deeply, go a long way.",
      equation: "knn",
      hint: "Move to query a point. Change k and watch the boundary shift.",
      figure: "k-nearest-neighbour classifier, three classes",
    },
    {
      key: "quant",
      label: "Quantitative systems",
      statement: "Randomness has structure, if you collect enough of it.",
      body: "Drop enough balls through a field of pegs and a bell curve appears. Markets aren't Galton boards, but the instinct carries over: look past the single outcome to the distribution underneath.",
      equation: "binomial",
      hint: "Click to release a burst.",
      figure: "Galton board converging to a normal distribution",
    },
  ] satisfies Plate[],
} as const;

/* ------------------------------------------------------------------------ */
/* CHAPTER 03: BUILDING THINGS                                              */
/* ------------------------------------------------------------------------ */
export const building = {
  intro:
    "Understanding something is half the fun. The other half is making it run, in public, for people who will never read the source.",
  starscale: {
    eyebrow: "Before",
    name: "Starscale",
    kind: "Web development agency",
    body: [
      "Starscale is where my code met other people's problems. An agency means briefs, feedback, and websites that have to work for people who will never wonder how.",
      "It's where I learned the other half of engineering: turning an idea into a product someone actually uses.",
    ],
    pipeline: ["Brief", "Wireframe", "Design", "Build", "Ship"],
    facts: [
      { label: "Role", value: "Head developer" },
      { label: "When", value: "2025–26" },
      { label: "Proudest build", value: "A hotel management system" },
    ],
  },
  /**
   * The cut between the two projects: the agency's line (brief → ship) closes
   * into Lazybull's loop (learning feeds strategy). Editorial, no new facts.
   */
  evolution: {
    label: "From a pipeline to a loop",
    before: "A pipeline ends when it ships.",
    after: "A system keeps running.",
    figure: "A line of five steps closes into a loop: learning feeds back into strategy.",
  },
  lazybull: {
    eyebrow: "Now",
    name: "Lazybull Quant Master",
    kind: "Quantitative trading, backtesting, simulation and learning ecosystem",
    lead: "Everything I care about, in one system.",
    body: [
      "Lazybull is where a market idea becomes a hypothesis, the hypothesis becomes a strategy, and the strategy gets backtested, stressed with simulation and understood before anyone trusts it.",
      "Half engine, half classroom.",
    ],
    /** The system diagram: modules named by the owner + the data they need */
    system: [
      { id: "data", label: "Market data", note: "history in" },
      { id: "strategy", label: "Strategy", note: "a hypothesis, written down" },
      { id: "backtest", label: "Backtesting", note: "tested against the past" },
      { id: "simulation", label: "Simulation", note: "stressed against futures that didn't happen" },
      { id: "ai", label: "AI-driven systems", note: "models in the loop" },
      { id: "learning", label: "Learning", note: "understanding out" },
    ],
    insight: "A strategy isn't a number. It's a distribution.",
    equation: "gbm" as EquationKey,
    disclaimer: "All visuals use synthetic data. Nothing here is a trading result.",
  },
} as const;

/* ------------------------------------------------------------------------ */
/* CHAPTER 04: THE ACHIEVEMENTS  (items come from content/achievements.ts)   */
/* ------------------------------------------------------------------------ */
export const record = {
  intro: "A few checkpoints along the way. None of them is the destination.",
} as const;

/* ------------------------------------------------------------------------ */
/* CHAPTER 05: WHAT'S NEXT?                                                 */
/* ------------------------------------------------------------------------ */
export const next = {
  lines: [
    "I've spent years learning how things work.",
    "Now I want to build things that change how they work.",
  ],
  finale: "The system is still running.",
  connect: "Open a connection.",
  back: "Back to the interface",
  /**
   * End credits. Every line is a fact about this page itself (who made it,
   * what it is set in and built with, how it is rendered). `particles` is
   * filled with the live particle count of the visitor's device tier.
   */
  credits: {
    title: "The story of a builder",
    rows: [
      { role: "Designed and engineered by", value: "Shaurya Negi" },
      { role: "Set in", value: "Host Grotesk, Geist Mono" },
      { role: "Built with", value: "Next.js, GSAP, Three.js" },
      { role: "Rendered", value: "Live, in your browser" },
    ],
    /** unit label for the live particle count, e.g. "26,000 particles" */
    particles: "particles",
    note: "No footage. Every frame on this page is computed as you scroll.",
  },
} as const;

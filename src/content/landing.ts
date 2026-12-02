/**
 * LANDING PAGE COPY (route: /)
 * "The engineering interface": what this person can build.
 */

export const hero = {
  /** The page's single h1. Two lines on desktop. */
  headline: ["Curiosity compiles", "into code."],
  /** Supporting paragraph under the headline */
  intro:
    "Developer and technical founder. I've been writing code since Class 6, mostly to find out how things work. Right now that means building Lazybull Quant Master, where markets, mathematics and software meet.",
  /** Key / value facts shown as a compact spec row */
  facts: [
    { key: "Now", value: "Lazybull Quant Master" },
    { key: "Before", value: "Starscale" },
    { key: "Since", value: "Class 6" },
  ],
  /** The three directions, shown as a quiet status bar along the hero's foot */
  directions: ["Building systems", "Exploring intelligence", "Engineering possibilities"],
  /** Terminal accent (owner-provided). `cmd` lines are typed, `out` lines print. */
  terminal: [
    { cmd: "whoami", out: "developer / builder / mathematics enthusiast" },
    { cmd: "current_focus", out: "quantitative systems, AI, algorithms" },
    { cmd: "status", out: "building something interesting..." },
  ],
  /** Caption for the hero's live vector-field figure */
  figure: {
    title: "Fig. 1",
    caption: "Vector field. Your cursor is a point charge.",
  },
} as const;

export const gateway = {
  /** Small lead-in line */
  lead: "That's the interface.",
  /** The big line (h2) */
  title: "Meet the person running it.",
  /** Link label to /about */
  cta: "Enter the story",
  sub: "Chapter by chapter: how a Class 6 curiosity turned into a builder.",
} as const;

/**
 * ACHIEVEMENTS: real ones only, exactly as provided by the owner.
 * No dates are given, so none are shown (don't invent them).
 */

export type Achievement = {
  id: string;
  /** The big typographic glyph */
  metric: string;
  /** If numeric, the value to count up to */
  count?: number;
  title: string;
  context: string;
  category: string;
  detail: string;
};

export const ACHIEVEMENTS: Achievement[] = [
  {
    id: "leetcode",
    metric: "1600",
    count: 1600,
    title: "LeetCode rating",
    context: "LeetCode",
    category: "Competitive programming",
    detail: "A number that only moves when you solve things, not when you read about them.",
  },
  {
    id: "ashoka",
    metric: "2nd",
    title: "Second prize, Ashoka University",
    context: "Ashoka University",
    category: "Machine learning",
    detail: "For a project built on k-nearest neighbours (KNN).",
  },
  {
    id: "sih",
    metric: "R1",
    title: "Smart India Hackathon",
    context: "Smart India Hackathon",
    category: "Hackathon",
    detail: "Cleared Round 1.",
  },
  {
    id: "productathon",
    metric: "IITR",
    title: "Productathon, E-Summit",
    context: "IIT Roorkee",
    category: "Product",
    detail: "Participated in the Productathon at IIT Roorkee's E-Summit.",
  },
  {
    id: "frags",
    metric: "Lead",
    title: "Lead Designer, Frags and Faves",
    context: "Venture Studios BYOB program",
    category: "Design",
    detail: "Led design for Frags and Faves under the Venture Studios BYOB program.",
  },
];

export const recordCopy = {
  label: "Record",
  title: "On the record.",
} as const;

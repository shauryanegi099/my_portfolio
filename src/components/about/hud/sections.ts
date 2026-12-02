/**
 * The /about scroll map as the HUD and MathDrift see it: the opening + the
 * five chapters, in document order. Ids match the section roots (see
 * content/story.ts `chapters`). "Opening" is a functional UI label.
 */
import { chapters } from "@/content/story";

export type HudSection = { id: string; index: string; label: string };

export const HUD_SECTIONS: readonly HudSection[] = [
  { id: "opening", index: "00", label: "Opening" },
  ...chapters.map((c) => ({ id: c.id, index: c.index, label: c.label })),
];

/** "05": the number of real chapters (the opening is chapter 00). */
export const CHAPTER_TOTAL = String(chapters.length).padStart(2, "0");

/** Index of each section in HUD_SECTIONS, for readable chapter sets. */
export const SECTION = {
  opening: 0,
  beginning: 1,
  thinking: 2,
  building: 3,
  record: 4,
  next: 5,
} as const;

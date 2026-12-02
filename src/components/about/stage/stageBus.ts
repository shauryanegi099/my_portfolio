"use client";

/**
 * Tiny shared state between the /about DOM chapters and the WebGL particle
 * stage. NOT React state: plain mutable objects read every frame by the
 * stage's render loop. Writing here never re-renders anything.
 *
 * The stage maps scroll to formations BY ITSELF (using the chapter section
 * ids). Chapters only use this bus for optional accents:
 *
 *   import { stageBus } from "@/components/about/stage/stageBus";
 *   stageBus.pulse(0.8);            // radial shockwave through the particles
 *   stageBus.focus = 2;             // chapter-specific highlight index (e.g. record item)
 *   stageBus.dim = 0.4;             // ask the stage to recede (0..1 multiplier), reset to 1 after
 *   stageBus.warp = 0.6;            // chapter fly-through: the camera pushes forward (0..1)
 *   stageBus.plate = 2.4;           // chapter 02: which plate's mathematics the surface takes (0..4)
 *   stageBus.preview = 5;           // hold the film on a formation (the chapter index); -1 = follow scroll
 *   stageBus.matte = 1;             // close the letterbox for a film moment (opening, climax, ending)
 *   stageBus.cinema = 1;            // play mode: the letterbox stays closed throughout
 */

type PulseListener = (strength: number) => void;

const pulseListeners = new Set<PulseListener>();

export const stageBus = {
  /** -1 = none. Chapter-specific highlight (e.g. which achievement is active). */
  focus: -1,
  /** Brightness multiplier requested by the current chapter (0..1). */
  dim: 1,
  /**
   * Chapter fly-through, 0..1 (written by ChapterTitle while its slate exits):
   * the camera pushes forward through the formation, the lens widens and the
   * field streaks outward. Always returned to 0.
   */
  warp: 0,
  /**
   * Chapter 02: fractional plate position, 0 = Algorithms … 4 = Quantitative
   * systems (written by the plate track; integers at rest, fractions while a
   * plate travels). The film's surface takes each plate's mathematics.
   */
  plate: 0,
  /**
   * ≥ 0: hold the film on this formation index regardless of scroll (the
   * chapter index previews a chapter by morphing the film to it). -1 = follow
   * the scroll.
   */
  preview: -1,
  /**
   * Letterbox matte, 0 (open, full frame) .. 1 (closed, cinema bars). Chapters
   * set a target; the <Letterbox> eases toward it. Used for the three film
   * moments only: the opening, the Lazybull insight and the ending.
   */
  matte: 0,
  /** 1 while the page is playing itself (PlayMode): the letterbox stays closed for the whole run. */
  cinema: 0,
  /** Live particle count of the film on this device (0 until it mounts / if WebGL is unavailable). */
  particles: 0,
  /**
   * How open the film's shutter is, 0..1 (written by the stage every frame,
   * read by the trail effect): 0 at rest, up to 1 while the film is in flight
   * (a morph, a fly-through, the ignition, the plate track travelling).
   */
  trail: 0,
  /** Normalized pointer in viewport space, -1..1 (written by the stage). */
  pointer: { x: 0, y: 0 },
  /** Fire a shockwave through the particles. */
  pulse(strength = 1) {
    pulseListeners.forEach((fn) => fn(strength));
  },
  onPulse(fn: PulseListener) {
    pulseListeners.add(fn);
    return () => {
      pulseListeners.delete(fn);
    };
  },
};

// QA hook (development only): lets the headless probes drive the film.
if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
  (window as unknown as { __stageBus?: typeof stageBus }).__stageBus = stageBus;
}

/**
 * Section ids the stage reads (in document order). Every /about chapter MUST
 * render its root <section> with the matching id.
 */
export const STAGE_SECTIONS = [
  "opening",
  "ch-beginning",
  "ch-thinking",
  "ch-starscale",
  "ch-lazybull",
  "ch-record",
  "ch-next",
] as const;

export type StageSectionId = (typeof STAGE_SECTIONS)[number];

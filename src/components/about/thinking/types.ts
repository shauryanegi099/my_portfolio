/**
 * Contract between the Chapter 02 shell (ChapterThinking) and each plate.
 *
 * A plate component renders ONLY its live visualization (plus any tiny
 * controls it needs, e.g. a k selector). It must fill its parent box
 * (absolute inset-0 or w-full h-full). All text (label, statement, body,
 * equation, hint, figure caption) is rendered by the shell from
 * content/story.ts -> thinking.plates.
 *
 * `active` is true while the plate is powered: the one in focus (desktop
 * track / visible slide on mobile) once the deck has come into view. Plates
 * MUST pause their simulation loop when not active (pass `paused={!active}`
 * to <Canvas2D>).
 */
export type PlateProps = {
  active: boolean;
};

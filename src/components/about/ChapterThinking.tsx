"use client";

/**
 * CHAPTER 02 — THE WAY I THINK  (#ch-thinking)
 *
 * Title card (shared ChapterTitle) with the intro set as a statement and a
 * small contents index of the five plates (each entry jumps to its plate),
 * then the plate track: on desktop a tracking shot through five plates in
 * depth (a sticky frame; the film behind takes each plate's mathematics), a
 * swipe carousel below 1024px, a still vertical stack under reduced motion.
 * See ./thinking/PlateTrack.tsx.
 */
import { useRef } from "react";
import ChapterTitle from "./ChapterTitle";
import PlateTrack, { type PlateNav } from "./thinking/PlateTrack";
import { chapters, thinking } from "@/content/story";

export default function ChapterThinking() {
  const navRef = useRef<PlateNav | null>(null);

  return (
    <section id="ch-thinking" className="relative">
      <ChapterTitle chapter={chapters[1]}>
        <div className="grid grid-cols-12 gap-x-4 gap-y-12 md:gap-x-6">
          <p className="col-span-12 max-w-[40ch] text-statement text-fog lg:col-span-7 lg:col-start-6">
            {thinking.intro}
          </p>
          <nav
            aria-label="The five plates of this chapter"
            className="col-span-12 sm:col-span-8 md:col-span-6 lg:col-span-4 lg:col-start-1 lg:row-start-1 lg:self-end"
          >
            <ol>
              {thinking.plates.map((plate, i) => (
                <li key={plate.key}>
                  <button
                    type="button"
                    onClick={() => navRef.current?.(i)}
                    className="group flex min-h-11 w-full items-center gap-5 border-t border-line text-left transition-colors duration-300 hover:border-line-strong"
                  >
                    <span className="mono-label tnum text-dim transition-colors duration-300 group-hover:text-violet-hi">
                      {`02.${i + 1}`}
                    </span>
                    <span className="mono-label text-mute transition-colors duration-300 group-hover:text-paper">
                      {plate.label}
                    </span>
                    <span
                      aria-hidden="true"
                      className="mono-label ml-auto -translate-x-1 text-dim opacity-0 transition-[opacity,transform] duration-300 group-hover:translate-x-0 group-hover:opacity-100"
                    >
                      →
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </ChapterTitle>
      <PlateTrack navRef={navRef} />
    </section>
  );
}

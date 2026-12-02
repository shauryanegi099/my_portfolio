"use client";

/**
 * CHAPTER 03: BUILDING THINGS  (#ch-building)
 *
 *   ChapterTitle (+ building.intro, + a two-line contents index)
 *   #ch-starscale  "Before": FIG. 3.1, a page drawn from brief to ship
 *   #ch-evolution  the cut: FIG. 3.2, the pipeline closes into a loop
 *   #ch-lazybull   "Now": the climax, pinned over the Monte Carlo film
 *
 * The WebGL stage reads #ch-starscale and #ch-lazybull by id to switch
 * formations (blueprint; paths -> distribution). Keep both ids. Whatever sits
 * between them counts as the tail of Starscale for the film: the blueprint
 * dissolves into the Monte Carlo fan behind the evolution scene.
 */
import { chapters, building } from "@/content/story";
import { PROJECTS } from "@/content/projects";
import { TransitionLink } from "@/components/system/PageTransition";
import ChapterTitle from "./ChapterTitle";
import Starscale from "./building/Starscale";
import Evolution from "./building/Evolution";
import Lazybull from "./building/Lazybull";
import Scrim from "./building/Scrim";

const chapter = chapters[2];

/** `id` is where the row lands (Lazybull's is an anchor just inside #ch-lazybull, see Lazybull.tsx). */
const CONTENTS = [
  { index: "03.1", id: "ch-starscale", name: building.starscale.name, era: building.starscale.eyebrow, live: false },
  {
    index: "03.2",
    id: "lazybull",
    name: building.lazybull.name,
    era: building.lazybull.eyebrow,
    live: !!PROJECTS.find((p) => p.id === "lazybull")?.live,
  },
];

export default function ChapterBuilding() {
  return (
    <section id="ch-building" aria-label={`Chapter ${chapter.index}: ${chapter.label}`} className="relative">
      <ChapterTitle chapter={chapter}>
        <div className="grid grid-cols-12 gap-x-4 gap-y-12 md:gap-x-6">
          <p className="col-span-12 -ml-[0.3em] max-w-[40ch] text-lead text-fog md:col-span-8 lg:col-span-5">
            <Scrim>{building.intro}</Scrim>
          </p>
          <nav
            aria-label={`Chapter ${chapter.index} contents`}
            className="col-span-12 md:col-span-8 lg:col-span-4 lg:col-start-9 lg:self-end"
          >
            <ol className="border-t border-line">
              {CONTENTS.map((c) => (
                <li key={c.id} className="border-b border-line">
                  <TransitionLink
                    href={`/about#${c.id}`}
                    className="group flex min-h-11 items-baseline gap-4 py-3"
                    data-cursor="link"
                  >
                    <span className="mono-label tnum w-10 shrink-0 text-dim transition-colors duration-300 group-hover:text-violet-hi">
                      {c.index}
                    </span>
                    <span className="flex-1 text-base text-paper transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1">
                      {c.name}
                    </span>
                    <span className="mono-label inline-flex shrink-0 items-center gap-2 text-mute">
                      {c.live && <span className="status-dot" aria-hidden="true" />}
                      {c.era}
                    </span>
                  </TransitionLink>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </ChapterTitle>
      <Starscale />
      <Evolution />
      <Lazybull />
    </section>
  );
}

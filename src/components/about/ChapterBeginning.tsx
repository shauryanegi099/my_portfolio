"use client";

/**
 * CHAPTER 01 · THE BEGINNING  (#ch-beginning)
 *
 *   1. ChapterTitle card ("Class 6. One computer. Endless curiosity.") with
 *      beginning.body as its lead: the first paragraph as a two-tone statement
 *      (the set-up in fog, the punchline in paper), the second offset right.
 *   2. The Evolution: one device that grows from a kid's first terminal into a
 *      multi-pane engineering environment, driven by the stage timeline.
 *        ≥1024px  pinned + scrubbed (beginning/EvolutionDesktop)
 *        <1024px  four stacked frames + sticky vertical rail (EvolutionMobile)
 *        reduced  final environment + the full stage list, no motion
 */
import ChapterTitle from "./ChapterTitle";
import SplitReveal from "@/components/ui/SplitReveal";
import { beginning, chapters } from "@/content/story";
import EvolutionDesktop from "./beginning/EvolutionDesktop";
import EvolutionMobile from "./beginning/EvolutionMobile";

/** Split a paragraph into sentences without regex lookbehind (Safari < 16.4). */
function sentences(text: string): string[] {
  const parts = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
  return parts ? parts.map((s) => s.trim()).filter(Boolean) : [text];
}

export default function ChapterBeginning() {
  const chapter = chapters[0];
  const [setup, ...punch] = sentences(beginning.body[0]);

  return (
    <section id="ch-beginning" aria-label={`Chapter ${chapter.index}: ${chapter.label}`} className="relative">
      <ChapterTitle chapter={chapter}>
        <div className="grid grid-cols-12 gap-x-4 gap-y-8 md:gap-x-6">
          <SplitReveal
            as="p"
            type="lines"
            variant="rise"
            delay={0.1}
            className="col-span-12 max-w-[32ch] text-statement md:col-span-9 lg:col-span-6"
          >
            <span className="text-fog">{setup}</span>
            {punch.length > 0 && <span className="text-paper"> {punch.join(" ")}</span>}
          </SplitReveal>
          {beginning.body.slice(1).map((p) => (
            <SplitReveal
              key={p}
              as="p"
              type="lines"
              variant="fade"
              delay={0.25}
              className="col-span-12 max-w-[38ch] text-lead text-fog md:col-span-7 md:col-start-6 lg:col-span-4 lg:col-start-8 lg:self-end"
            >
              {p}
            </SplitReveal>
          ))}
        </div>
      </ChapterTitle>
      <EvolutionDesktop />
      <EvolutionMobile />
    </section>
  );
}

import type { Metadata } from "next";
import { site } from "@/content/site";
import StageMount from "@/components/about/stage/StageMount";
import AboutHud from "@/components/about/AboutHud";
import Letterbox from "@/components/about/Letterbox";
import ChapterIndex from "@/components/about/ChapterIndex";
import PlayMode from "@/components/about/PlayMode";
import Score from "@/components/about/Score";
import MathDrift from "@/components/about/MathDrift";
import Opening from "@/components/about/Opening";
import ChapterBeginning from "@/components/about/ChapterBeginning";
import ChapterThinking from "@/components/about/ChapterThinking";
import ChapterBuilding from "@/components/about/ChapterBuilding";
import ChapterRecord from "@/components/about/ChapterRecord";
import ChapterNext from "@/components/about/ChapterNext";

const description =
  "The human behind the code: from a Class 6 curiosity to Lazybull Quant Master. Algorithms, mathematics, physics and the systems in between.";

export const metadata: Metadata = {
  title: "The story of a builder",
  description,
  alternates: { canonical: "/about" },
  // metadata merges shallowly: restate the inherited keys inside these objects
  openGraph: {
    type: "website",
    siteName: site.name,
    title: `The story of a builder · ${site.name}`,
    description,
    url: "/about",
  },
  twitter: { card: "summary_large_image", title: `The story of a builder · ${site.name}`, description },
};

/**
 * PAGE 02 — THE HUMAN BEHIND THE CODE
 * Purpose: make someone think "who is this person? I want to know more."
 *
 * Layers (back → front):
 *   z-0   StageMount   fixed WebGL particle film, driven by scroll (decorative)
 *   z-10  MathDrift    fixed floating mathematical fragments (parallax, decorative)
 *   z-20  <main>       the chapters (semantic content, transparent backgrounds)
 *   z-30  Letterbox    the cinema matte: closes for the opening, climax and ending
 *   z-40  AboutHud     fixed instrument frame: chapter, progress, coordinates
 *   z-45  ChapterIndex the navigation: the chapters step back, the film is the menu
 *   z-46  PlayMode     the page plays itself; its slate sits in the top bar
 *   (Score has no layer: it is the film's sound, synthesised, off until asked for)
 */
export default function AboutPage() {
  return (
    <>
      <StageMount />
      <MathDrift />
      {/* overflow-x-clip: scenes scale type past the lens; clip is not a scroll
          container, so every sticky scene inside still sticks to the viewport */}
      <main id="main" className="relative z-20 overflow-x-clip">
        <Opening />
        <ChapterBeginning />
        <ChapterThinking />
        <ChapterBuilding />
        <ChapterRecord />
        <ChapterNext />
      </main>
      <Letterbox />
      <AboutHud />
      <ChapterIndex />
      <PlayMode />
      <Score />
    </>
  );
}

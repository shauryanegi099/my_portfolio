"use client";

/**
 * STACK (#stack): what this person builds with, as an inventory and as a
 * system.
 *
 *   01 ───────────────────────────────────────────────── STACK
 *   Everything is a graph.                     intro · note
 *
 *   ■ LANG          03   ┌ FIG. 2 ──────────────────────────────┐
 *   Programming          │  the skill graph (lattice, BFS,      │
 *   …                    │  hover neighbourhoods, drag)         │
 *   □ WEB           05   │                                      │
 *   …                    ├──────────────────────────────────────┤
 *                        │ › bfs("dsa")   depth 3 · visited …   │
 *                        └──────────────────────────────────────┘
 *
 * The list (lg 4/12) is real, scannable text; the figure (lg 8/12) is the
 * instrument. They cross-highlight through a tiny imperative bus.
 * Signature move: when FIG. 2 scrolls in, it boots as a breadth-first search
 * from its hub, the list's depth column ticking along, then falls still.
 *
 * Phones / tablets: the figure first (it answers the intro's invitation),
 * then the list (two columns on tablets).
 */
import { useState } from "react";
import SectionHeader from "@/components/ui/SectionHeader";
import { skillsCopy } from "@/content/skills";
import SkillGraph from "./SkillGraph";
import SkillList from "./stack/SkillList";
import { createStackBus } from "./stack/bus";

export default function Stack() {
  const [bus] = useState(createStackBus);

  return (
    <section id="stack" aria-labelledby="stack-title" className="relative">
      <div className="frame gutter py-28 md:py-40">
        <SectionHeader
          id="stack-title"
          index="01"
          label={skillsCopy.label}
          title={skillsCopy.title}
          intro={skillsCopy.intro}
          aside={<p className="mono-label text-dim">{skillsCopy.note}</p>}
        />

        <div className="mt-14 grid grid-cols-12 gap-x-4 gap-y-14 md:mt-20 md:gap-x-6 lg:mt-24">
          <div className="col-span-12 lg:col-span-4 lg:row-start-1 lg:pr-4 xl:pr-10">
            <SkillList bus={bus} />
          </div>
          {/* tall desktop viewports: the instrument stays in view while the list
              (the longer column) scrolls past it, so list hovers always light a
              visible graph */}
          <div className="order-first col-span-12 lg:order-none lg:col-span-8 lg:col-start-5 lg:row-start-1 lg:self-start lg:[@media(min-height:860px)]:sticky lg:[@media(min-height:860px)]:top-24">
            <SkillGraph bus={bus} />
          </div>
        </div>
      </div>
    </section>
  );
}

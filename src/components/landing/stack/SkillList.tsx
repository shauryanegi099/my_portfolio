"use client";

/**
 * The Stack inventory as real text: four categories (mono code + count,
 * label, note) and their skills. No levels, no bars: an inventory.
 *
 * Cross-highlighting with FIG. 2 runs through the bus, never React state:
 *   hover an item      → its node and neighbourhood light in the graph
 *   hover a category   → the whole cluster lights
 *   graph hover/focus  → the item (and its neighbours) light here
 *   a BFS in the graph → each item gains its depth (d0, d1, …) as it is reached
 *
 * Entrance: hairlines draw left → right, blocks arrive quietly (the hero's
 * datasheet rhythm). Reduced motion: static.
 */
import { useEffect, useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import type { SkillCategory } from "@/content/skills";
import { CATEGORIES, CATEGORY, INDEX, NEIGHBOURS, NODES } from "./model";
import type { Depths, Highlight, StackBus } from "./bus";
import Glyph from "./Glyph";

export default function SkillList({ bus }: { bus: StackBus }) {
  const ref = useRef<HTMLDivElement>(null);

  // bus ⇄ DOM
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const items: HTMLElement[] = [];
    el.querySelectorAll<HTMLElement>("[data-sid]").forEach((li) => {
      const i = INDEX.get(li.dataset.sid ?? "");
      if (i !== undefined) items[i] = li;
    });
    const heads = Array.from(el.querySelectorAll<HTMLElement>("[data-cat-head]"));

    const onHighlight = (h: Highlight) => {
      const hot = new Set<number>();
      let focal = -1;
      if (h?.kind === "node") {
        focal = h.i;
        hot.add(h.i);
        NEIGHBOURS[h.i].forEach((j) => hot.add(j));
      } else if (h?.kind === "cat") {
        CATEGORY.get(h.cat)?.nodes.forEach((i) => hot.add(i));
      }
      el.toggleAttribute("data-dim", !!h);
      items.forEach((li, i) => {
        li.toggleAttribute("data-hot", hot.has(i));
        li.toggleAttribute("data-focal", i === focal);
      });
      heads.forEach((hd) => hd.toggleAttribute("data-focal", h?.kind === "cat" && h.cat === hd.dataset.catHead));
    };
    const onDepths = (d: Depths | null) => {
      items.forEach((li, i) => {
        const v = d ? d[i] : -1;
        const tag = li.querySelector<HTMLElement>("[data-depth]");
        if (tag) tag.textContent = v >= 0 ? `d${v}` : "";
        li.toggleAttribute("data-visited", v >= 0);
      });
    };
    onHighlight(bus.highlight());
    onDepths(bus.depths());
    const offHighlight = bus.onHighlight(onHighlight);
    const offDepths = bus.onDepths(onDepths);

    // mouse only: touch has no hover, and the graph is where taps act
    const from = (t: EventTarget | null): Highlight => {
      const node = t instanceof Element ? t.closest<HTMLElement>("[data-sid],[data-cat-head]") : null;
      if (!node || !el.contains(node)) return null;
      if (node.dataset.sid) {
        const i = INDEX.get(node.dataset.sid);
        return i === undefined ? null : { kind: "node", i };
      }
      return { kind: "cat", cat: node.dataset.catHead as SkillCategory };
    };
    const key = (h: Highlight) => (!h ? "" : h.kind === "node" ? `n${h.i}` : `c${h.cat}`);
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const h = from(e.target);
      if (h) bus.setHighlight(h);
    };
    const onOut = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const a = from(e.target);
      if (!a) return;
      const b = from(e.relatedTarget);
      if (key(a) === key(b)) return;
      if (key(bus.highlight()) === key(a)) bus.setHighlight(b);
    };
    el.addEventListener("pointerover", onOver);
    el.addEventListener("pointerout", onOut);
    return () => {
      offHighlight();
      offDepths();
      el.removeEventListener("pointerover", onOver);
      el.removeEventListener("pointerout", onOut);
    };
  }, [bus]);

  // entrance
  useGSAP(
    () => {
      const el = ref.current;
      if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const st = { trigger: el, start: "top 86%", once: true };
      gsap.from(el.querySelectorAll("[data-rule]"), {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 1.5,
        stagger: 0.09,
        ease: "glide",
        scrollTrigger: st,
      });
      gsap.from(el.querySelectorAll("[data-block]"), {
        opacity: 0,
        duration: 1.1,
        stagger: 0.09,
        delay: 0.2,
        ease: "power2.out",
        scrollTrigger: st,
      });
    },
    { scope: ref },
  );

  return (
    <div ref={ref} className="group/list grid grid-cols-1 md:grid-cols-2 md:gap-x-6 lg:grid-cols-1">
      {CATEGORIES.map((c) => (
        <div key={c.cat} className="relative pb-8 pt-4 md:pb-9 lg:pb-7">
          <span aria-hidden="true" data-rule="" className="absolute inset-x-0 top-0 h-px bg-line-strong" />
          <div data-block="">
            <div data-cat-head={c.cat} className="group/head">
              <p className="flex items-center justify-between gap-4">
                <span className="mono-label flex items-center gap-2.5 text-mute transition-colors duration-300 group-data-[focal]/head:text-paper">
                  <Glyph cat={c.cat} className="text-fog" />
                  {c.code}
                </span>
                <span className="mono-label tnum text-dim">
                  <span className="sr-only">Skills: </span>
                  {String(c.nodes.length).padStart(2, "0")}
                </span>
              </p>
              <h3 className="mt-2.5 text-base font-medium leading-snug text-paper">{c.label}</h3>
              <p className="mt-0.5 text-sm leading-snug text-mute">{c.note}</p>
            </div>
            {/* phones: an editorial run-in list (no hover there, so no rows to aim at);
                tablet and up: datasheet rows with the hover marker and the depth column */}
            <ul className="mt-3 flex flex-wrap gap-x-2.5 gap-y-0.5 md:mt-3.5 md:block">
              {c.nodes.map((i, k) => (
                <li
                  key={NODES[i].id}
                  data-sid={NODES[i].id}
                  className="group/item relative flex items-baseline gap-2.5 text-[0.9375rem] leading-6 text-fog transition-[color,opacity] duration-300 data-[hot]:text-paper data-[visited]:text-paper group-data-[dim]/list:not-data-[hot]:opacity-35 md:justify-between md:gap-4 md:py-0.5 md:pl-4"
                >
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-3 hidden size-[5px] bg-violet opacity-0 transition-opacity duration-300 group-data-[focal]/item:opacity-100 md:block"
                  />
                  <span className="min-w-0">{NODES[i].label}</span>
                  <span
                    data-depth=""
                    aria-hidden="true"
                    className="hidden shrink-0 font-mono text-[0.6875rem] tnum text-violet-hi md:inline"
                  />
                  {k < c.nodes.length - 1 && (
                    <span aria-hidden="true" className="text-dim md:hidden">
                      /
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
    </div>
  );
}

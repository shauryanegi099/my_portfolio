"use client";

/**
 * <SkillGraph> — FIG. 2, the stack as a graph you can run algorithms on.
 *
 *   ┌ |V| 17 · |E| 23 · α 0.000                  ■ LANG □ WEB ◆ CS ◇ MATH ┐
 *   │  · · · · · · · · · · · · · · · · · · · · · · · · · · · · · · · · ·  │
 *   │  ■ TypeScript ─────── ◆ Object-oriented programming                  │
 *   │       │                   ◆ Data structures & algorithms ── ◆ …     │   nodes on a
 *   │  ■ JavaScript ───────────────╯                                       │   lattice
 *   │  …                                                                   │
 *   ├──────────────────────────────────────────────────────────────────────┤
 *   │ › bfs("next.js")                              depth 5 · visited 17/17 │   live readout
 *   │ next.js → react · node.js → javascript · tailwind · express → …       │
 *   └──────────────────────────────────────────────────────────────────────┘
 *   FIG. 2 · Edges join subjects that build on each other. Click a node …
 *
 * React renders the static skeleton once per measured size; everything that
 * moves lives in ./stack/engine.ts (layout in idle slices, BFS, hover, drag,
 * keyboard, packets, readout). Accessible: each skill is a focusable
 * role="button" with its links in the label; Enter / Space runs the search,
 * arrows move spatially, Escape clears; the result is announced politely.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useGSAP } from "@/lib/gsap";
import { useIsomorphicLayoutEffect } from "@/lib/hooks";
import { SKILL_CATEGORIES, skillsCopy } from "@/content/skills";
import { CATEGORIES, E, EDGES, GLYPH, N, NEIGHBOURS, NODES } from "./stack/model";
import { gridOrigin } from "./stack/layout";
import {
  createSkillGraphEngine,
  geometryFor,
  labelText,
  type Geometry,
  type SkillGraphEngine,
} from "./stack/engine";
import type { StackBus } from "./stack/bus";
import Glyph from "./stack/Glyph";

/* State styling for the SVG (data attributes are toggled by the engine). */
const SG_CSS = `
[data-sg]:not([data-ready]) [data-sg-svg]{visibility:hidden}
[data-sg] .sg-e{stroke:rgb(236 235 230/.16);stroke-width:1;fill:none;transition:stroke .35s,opacity .35s}
[data-sg] .sg-e[data-hot]{stroke:rgb(236 235 230/.62)}
[data-sg] .sg-e[data-x]{stroke-dasharray:2 4}
[data-sg] .sg-t{stroke:#8b7bff;stroke-width:1.25;fill:none;visibility:hidden;transition:stroke-opacity .35s}
[data-sg][data-dim] .sg-e:not([data-hot]){opacity:.22}
[data-sg][data-dim] .sg-t:not([data-hot]){stroke-opacity:.28}
[data-sg] .sg-n{--c:#b4b3ae;--o:#101013;--lc:#b4b3ae;outline:none;transition:opacity .35s}
[data-sg][data-dim] .sg-n:not([data-hot]){opacity:.25}
[data-sg] .sg-n[data-hot],[data-sg] .sg-n:focus-visible{--c:#ecebe6;--lc:#ecebe6}
[data-sg] .sg-n[data-v]{--c:#8b7bff;--o:#2a2452;--lc:#ecebe6}
[data-sg] .sg-g{fill:var(--c);stroke:var(--c);stroke-width:1;transition:fill .3s,stroke .3s}
[data-sg] .sg-g[data-open]{fill:var(--o)}
[data-sg] .sg-n[data-v] .sg-g[data-open]{stroke:#b6abff}
[data-sg] .sg-l,[data-sg] .sg-d{font-family:var(--font-geist-mono),ui-monospace,monospace;paint-order:stroke;stroke:#101013;stroke-width:4px;stroke-linejoin:round}
[data-sg] .sg-l{fill:var(--lc);transition:fill .3s}
[data-sg] .sg-d{fill:#b6abff;opacity:0;transition:opacity .3s}
[data-sg] .sg-n[data-v] .sg-d{opacity:1}
[data-sg] .sg-b{fill:none;stroke:#ecebe6;stroke-width:1;opacity:0;transition:opacity .25s}
[data-sg] .sg-n[data-focal] .sg-b,[data-sg] .sg-n:focus-visible .sg-b{opacity:.9}
[data-sg] .sg-n[data-src] .sg-b{opacity:1;stroke:#b6abff}
[data-sg] .sg-p{fill:none;stroke:#8b7bff;stroke-width:1;opacity:0}
[data-sg] .sg-h{fill:transparent}
[data-sg] .sg-c{fill:#101013}
[data-sg] .sg-dot{fill:#ecebe6;opacity:0}
[data-sg] .sg-dot[data-v]{fill:#b6abff}
`;

/** selection brackets around a node: four 4px L-shapes at ±9px (crisp on the half-pixel lattice) */
const BRACKETS = "M-9 -5V-9H-5M5 -9H9V-5M9 5V9H5M-5 9H-9V5";

function NodeGlyph({ i }: { i: number }) {
  const g = GLYPH[NODES[i].cat];
  const open = g.open ? "" : undefined;
  return g.diamond ? (
    <rect className="sg-g" data-open={open} x={-2.8} y={-2.8} width={5.6} height={5.6} transform="rotate(45)" />
  ) : (
    <rect className="sg-g" data-open={open} x={-3} y={-3} width={6} height={6} />
  );
}

const nodeLabel = (i: number) =>
  `${NODES[i].label}, ${SKILL_CATEGORIES[NODES[i].cat].label}. Linked to ${NEIGHBOURS[i]
    .map((j) => NODES[j].label)
    .join(", ")}.`;

export default function SkillGraph({ bus, className = "" }: { bus: StackBus; className?: string }) {
  const rootRef = useRef<HTMLElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SkillGraphEngine | null>(null);
  const geoRef = useRef<Geometry | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hintId = `${uid}-hint`;
  const gridId = `${uid}-grid`;

  // measure the drawing area (the engine lays out for exactly this size)
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      if (!w || !h) return;
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    const ro = new ResizeObserver(() => {
      if (!raf) raf = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const geo = useMemo(() => (size ? geometryFor(size.w, size.h) : null), [size]);

  // engine lifetime (GSAP context: anything it creates synchronously is reverted too)
  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      const engine = createSkillGraphEngine(root, bus);
      engineRef.current = engine;
      if (geoRef.current) engine.setGeometry(geoRef.current);
      return () => {
        engine.destroy();
        engineRef.current = null;
      };
    },
    { scope: rootRef, dependencies: [bus] },
  );

  // a new geometry: the SVG below has been re-rendered for it, hand it over
  useIsomorphicLayoutEffect(() => {
    geoRef.current = geo;
    if (geo) engineRef.current?.setGeometry(geo);
  }, [geo]);

  const origin = geo ? gridOrigin(geo, geo.pitch) : null;

  return (
    <figure ref={rootRef} data-sg="" className={`relative ${className}`}>
      <style href="skill-graph-fig2" precedence="medium">
        {SG_CSS}
      </style>

      {/* the instrument */}
      <div className="relative bg-panel">
        {(["left-0 top-0 border-l border-t", "right-0 top-0 border-r border-t", "bottom-0 left-0 border-b border-l", "bottom-0 right-0 border-b border-r"] as const).map(
          (pos) => (
            <span key={pos} aria-hidden="true" className={`pointer-events-none absolute z-10 h-2 w-2 border-line-strong ${pos}`} />
          ),
        )}

        <div ref={areaRef} className="relative h-[480px] touch-manipulation md:h-[560px] lg:h-[620px]">
          {/* header strip: graph order / size, simulation energy, the shape legend */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-4 px-3.5 pt-3.5 md:px-6 md:pt-[1.1rem]"
          >
            <p className="hidden font-mono text-[0.6875rem] leading-4 text-dim tnum sm:block">
              |V| <span className="text-fog">{N}</span>
              <span className="px-2">·</span>|E| <span className="text-fog">{E}</span>
              <span className="pointer-coarse:hidden [.reduced_&]:hidden">
                <span className="px-2">·</span>α{" "}
                <span data-sg-alpha="" className="text-fog">
                  0.000
                </span>
              </span>
            </p>
            <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              {CATEGORIES.map((c) => (
                <li key={c.cat} className="mono-label flex items-center gap-1.5 text-mute">
                  <Glyph cat={c.cat} className="text-fog" />
                  {c.code}
                </li>
              ))}
            </ul>
          </div>

          {geo && origin && (
            <svg
              data-sg-svg=""
              viewBox={`0 0 ${geo.w} ${geo.h}`}
              width={geo.w}
              height={geo.h}
              className="absolute inset-0 block select-none"
              role="group"
              aria-label={`Skill graph: ${N} skills, ${E} links`}
            >
              <defs>
                <pattern
                  id={gridId}
                  width={geo.pitch}
                  height={geo.pitch}
                  patternUnits="userSpaceOnUse"
                  x={origin.x - 0.5}
                  y={origin.y - 0.5}
                >
                  <rect width="1" height="1" fill="rgb(236 235 230 / 0.075)" />
                </pattern>
              </defs>
              <rect
                aria-hidden="true"
                x={geo.pad.l - 6}
                y={geo.pad.t - 6}
                width={geo.w - geo.pad.l - geo.pad.r + 12}
                height={geo.h - geo.pad.t - geo.pad.b + 12}
                fill={`url(#${gridId})`}
              />
              <g aria-hidden="true">
                {EDGES.map((_, k) => (
                  <line key={k} data-sg-edge={k} className="sg-e" />
                ))}
              </g>
              <g aria-hidden="true">
                {EDGES.map((_, k) => (
                  <line key={k} data-sg-tree={k} className="sg-t" />
                ))}
              </g>
              <g aria-hidden="true">
                {Array.from({ length: geo.phone ? 4 : 7 }, (_, j) => (
                  <circle key={j} data-sg-dot="" className="sg-dot" r={1.3} />
                ))}
              </g>
              <g>
                {NODES.map((n) => (
                  <g
                    key={n.id}
                    data-sg-node={n.i}
                    className="sg-n"
                    role="button"
                    tabIndex={0}
                    aria-label={nodeLabel(n.i)}
                    aria-describedby={hintId}
                  >
                    <rect data-sg-hit="" className="sg-h" />
                    <rect data-sg-chip="" className="sg-c" />
                    <rect data-sg-ping="" className="sg-p" x={-7} y={-7} width={14} height={14} />
                    <g data-sg-gw="">
                      <NodeGlyph i={n.i} />
                    </g>
                    <path className="sg-b" d={BRACKETS} />
                    <text data-sg-label="" className="sg-l" fontSize={geo.fontSize} dy="0.35em">
                      {labelText(n.i, geo)}
                    </text>
                    <text data-sg-tag="" className="sg-d" fontSize={9.5} dy="0.35em" />
                  </g>
                ))}
              </g>
            </svg>
          )}
        </div>

        {/* live readout: the traversal, printed as it happens */}
        <div aria-hidden="true" className="border-t border-line px-3.5 pb-3.5 pt-3 md:px-6 md:pb-4">
          <div className="flex items-baseline justify-between gap-x-6 font-mono text-[0.75rem] leading-[1.125rem] md:text-[0.8125rem]">
            <p className="min-w-0 truncate">
              <span className="select-none text-dim">›&nbsp;</span>
              <span data-sg-call="" className="text-mute">
                bfs(·)
              </span>
            </p>
            <p className="shrink-0 text-[0.6875rem] tnum">
              <span data-sg-stats="" className="text-dim">
                idle
              </span>
            </p>
          </div>
          <p
            data-sg-trace=""
            className="mt-1 break-words font-mono text-[0.6875rem] leading-[1.125rem] md:text-[0.75rem]"
          />
        </div>
      </div>

      <figcaption className="mt-3 font-mono text-meta tracking-[0.01em] text-mute">
        <span className="mono-label text-paper">Fig. 2</span>
        <span aria-hidden="true" className="px-2 text-dim">
          ·
        </span>
        {skillsCopy.edgeLegend}
        <span className="text-dim pointer-coarse:hidden">
          {" "}
          Click a node to search from it<span className="[.reduced_&]:hidden">, drag to rearrange</span>.
        </span>
        <span className="hidden text-dim pointer-coarse:inline"> Tap a node to search from it.</span>
      </figcaption>

      <p id={hintId} className="sr-only">
        Enter or Space runs a breadth-first search from this skill. Arrow keys move between skills. Escape clears the
        search.
      </p>
      <p data-sg-live="" aria-live="polite" className="sr-only" />
    </figure>
  );
}

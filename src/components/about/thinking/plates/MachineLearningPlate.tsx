"use client";

/**
 * Plate 02.4 · Machine learning
 *
 * k-nearest neighbours on 90 seeded samples in three classes (dot / ring /
 * square; paper / fog / violet). The decision regions are a cached raster
 * recomputed incrementally (lib/knn.ts): changing k runs a visible scan,
 * adding a sample recomputes outward from it, and cells that change class
 * flash. The cursor is the query point (the system cursor hides; the plate
 * draws its own reticle), with lines to its k nearest samples, the dashed
 * neighbourhood N_k(x) and the vote as a label. Click / tap adds a sample of
 * the predicted class (max +40). k = 1 / 3 / 5 / 9 are real buttons.
 *
 * Reduced motion: regions computed at once, no scan, no orbit, no draw-on;
 * the query rests on a fixed point until the pointer moves it.
 */
import { useEffect, useRef, useState } from "react";
import Canvas2D from "@/components/ui/Canvas2D";
import type { PlateProps } from "../types";
import { BASE_SAMPLES, CLASS_NAMES, K_OPTIONS, KnnSim, MAX_ADDED, countClasses } from "./lib/knn";

const BASE_COUNTS = countClasses(BASE_SAMPLES);
const SHAPE_NAMES = ["dots", "rings", "squares"] as const;

function ClassMark({ c }: { c: number }) {
  return (
    <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" className="shrink-0">
      {c === 0 && <circle cx="5" cy="5" r="2.75" className="fill-paper" />}
      {c === 1 && <circle cx="5" cy="5" r="3.3" fill="none" strokeWidth="1.3" className="stroke-fog" />}
      {c === 2 && <rect x="2.2" y="2.2" width="5.6" height="5.6" className="fill-violet" />}
    </svg>
  );
}

export default function MachineLearningPlate({ active }: PlateProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<KnnSim | null>(null);
  const labelRef = useRef<HTMLParagraphElement>(null);
  const labelClassRef = useRef<HTMLSpanElement>(null);
  const labelVotesRef = useRef<HTMLSpanElement>(null);
  const [k, setK] = useState(5);
  const [data, setData] = useState<{ counts: [number, number, number]; added: number }>({
    counts: BASE_COUNTS,
    added: 0,
  });

  const getSim = () => (simRef.current ??= new KnnSim());

  useEffect(() => {
    const sim = getSim();
    sim.onData = (counts, added) => setData({ counts, added });
    sim.dom = {
      label: labelRef.current,
      labelClass: labelClassRef.current,
      labelVotes: labelVotesRef.current,
    };
    return () => sim.dispose();
  }, []);

  // focus: the first activation computes the regions in a visible scan; an
  // inactive plate only answers the pointer (its loop is paused by Canvas2D)
  useEffect(() => {
    getSim().setActive(active);
  }, [active]);

  // click (mouse) or tap (touch, not a swipe): add a sample of the predicted class
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let down: { x: number; y: number; t: number; type: string } | null = null;
    const onCanvas = (t: EventTarget | null) => t instanceof HTMLCanvasElement && root.contains(t);
    const onDown = (e: PointerEvent) => {
      if (!onCanvas(e.target) || (e.pointerType === "mouse" && e.button !== 0)) return;
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp, type: e.pointerType };
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const d = down;
      down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || e.timeStamp - d.t > 650) return;
      const r = root.getBoundingClientRect();
      getSim().addAt(e.clientX - r.left, e.clientY - r.top, d.type !== "mouse");
    };
    const onCancel = () => {
      down = null;
    };
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onCancel);
    return () => {
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onCancel);
    };
  }, []);

  const pickK = (value: number) => {
    setK(value);
    getSim().setK(value);
  };

  const total = data.counts[0] + data.counts[1] + data.counts[2];

  return (
    <div ref={rootRef} className="@container absolute inset-0 select-none">
      <Canvas2D
        className="absolute inset-0 h-full w-full"
        paused={!active}
        label={`k-nearest-neighbour classifier with k = ${k}: three classes of points and the decision regions they induce. Move to query a point, click to add one.`}
        cursor="hide"
        touchAction="manipulation"
        setup={(s) => getSim().setup(s)}
        draw={(f) => getSim().draw(f)}
      />

      {/* legend: classes by marker shape + tone, with live counts
          (header row when wide, footer row on a narrow plate) */}
      <ul className="mono-text pointer-events-none absolute left-4 top-4 flex gap-3.5 tnum @max-md:top-auto @max-md:bottom-5 @lg:left-6 @lg:top-6 @lg:gap-5">
        {CLASS_NAMES.map((name, c) => (
          <li
            key={name}
            className="flex items-center gap-2 text-fog"
            aria-label={`Class ${name}, ${SHAPE_NAMES[c]}: ${data.counts[c]} points`}
          >
            <ClassMark c={c} />
            <span aria-hidden="true">{name}</span>
            <span aria-hidden="true" className="text-dim">
              {data.counts[c]}
            </span>
          </li>
        ))}
      </ul>

      {/* k selector */}
      <div
        role="group"
        aria-label="Number of neighbours k"
        className="absolute right-2 top-2 flex items-center @lg:right-4 @lg:top-4"
      >
        <span aria-hidden="true" className="mono-text mr-1 text-dim">
          k =
        </span>
        {K_OPTIONS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={k === value}
            aria-label={`k = ${value}`}
            onClick={() => pickK(value)}
            className="group relative grid h-9 w-9 place-items-center text-mute transition-colors duration-300 hover:text-paper aria-pressed:text-paper pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <span className="mono-text tnum">{value}</span>
            <span
              aria-hidden="true"
              className="absolute inset-x-2.5 bottom-1.5 h-px origin-left scale-x-0 bg-violet transition-transform duration-500 ease-glide group-aria-pressed:scale-x-100"
            />
          </button>
        ))}
      </div>

      {/* the vote, riding next to the query point */}
      <p
        ref={labelRef}
        aria-hidden="true"
        className="mono-text pointer-events-none absolute left-0 top-0 whitespace-nowrap bg-void/80 px-1.5 py-px text-mute opacity-0 tnum will-change-transform"
      >
        {"ŷ = class "}
        <span ref={labelClassRef} className="text-paper" />
        {" · votes "}
        <span ref={labelVotesRef} className="text-violet-hi" />
      </p>

      {/* sample count + what the visitor added */}
      <div className="mono-text absolute bottom-2 left-4 flex items-center gap-3 text-dim tnum @max-md:left-auto @max-md:right-2 @lg:bottom-4 @lg:left-6">
        <span className="@max-md:hidden">
          n = <span className="text-fog">{total}</span>
        </span>
        {data.added > 0 && (
          <>
            <span className={data.added >= MAX_ADDED ? "text-violet-hi" : undefined}>
              +{data.added}/{MAX_ADDED}
            </span>
            <button
              type="button"
              onClick={() => getSim().reset()}
              className="grid h-9 place-items-center px-1 text-mute transition-colors duration-300 hover:text-paper pointer-coarse:h-11"
            >
              reset
            </button>
          </>
        )}
      </div>
    </div>
  );
}

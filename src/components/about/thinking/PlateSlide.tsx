"use client";

/**
 * One Chapter 02 plate: the text column (label, statement, body, equation,
 * hint) and the live figure in an instrument frame (corner ticks, hairlines,
 * caption, run state). One DOM for every mode; CSS decides the layout:
 *
 *   ≥1024px          a 100vw × 100vh plate on the sticky track
 *   <1024px          an 88vw slide of a scroll-snap carousel, text above viz
 *   reduced motion   (html.reduced) a plain block in a vertical stack
 *
 * DEPTH. On the desktop track a plate lives in 3D. Every block that moves on
 * its own carries data-z (the name of its layer): while the plate travels,
 * PlateTrack stands the layers off the plate's plane and lets them lose
 * light with distance, so they parallax against each other as the plate
 * turns. The chain from the plate down to each layer therefore keeps
 * transform-style: preserve-3d (no overflow, opacity or filter on it). At
 * rest none of them carries a transform.
 *
 * POWER. `on` (this plate is the one in focus, and the deck is in view) is
 * the instrument's one switch: the frame's ticks and hairlines draw, the
 * figure rises from its dimmed paused state, the run state reads Running.
 * Off, it all settles back. Plain CSS on data-on, so the same beat serves the
 * track, the carousel and (always on) the reduced-motion stack.
 *
 * The data-plate-* hooks are what PlateTrack's reveal animates; they are
 * never the same element as a data-z layer.
 */
import type { ReactNode } from "react";
import { Equation } from "@/components/ui/Equation";
import type { Plate, PlateKey } from "@/content/story";

/**
 * The content hints are written for a mouse ("move", "click", "drag"). On a
 * touch screen each plate answers differently, so coarse pointers get the
 * gesture that actually works there.
 */
const TOUCH_HINT: Record<PlateKey, string> = {
  algorithms: "Tap a cell to drop a wall.",
  mathematics: "Tap to probe a point. The function keeps changing.",
  physics: "Touch and hold to add a mass.",
  learning: "Tap to add a point. Change k and watch the boundary shift.",
  quant: "Tap to release a burst.",
};

/** preserve-3d for the links of the chain between a plate and its layers */
const DEEP = "lg:transform-3d [.reduced_&]:transform-flat";

function Hint({ plate }: { plate: Plate }) {
  return (
    <>
      <span aria-hidden="true" className="mono-label text-violet-hi">
        →
      </span>
      <span className="mono-label text-mute">
        <span className="pointer-coarse:hidden">{plate.hint}</span>
        <span className="hidden pointer-coarse:inline">{TOUCH_HINT[plate.key]}</span>
      </span>
    </>
  );
}

/**
 * The instrument frame. Off: nothing. On: the four corner ticks grow out of
 * their corners and a hairline runs from each tick to the next, clockwise.
 * data-hold (set by the desktop track) keeps it drawn after the plate has
 * powered down, until the plate is out of sight.
 */
function Frame() {
  const tick =
    "pointer-events-none absolute z-10 h-2 w-2 scale-0 border-line-strong transition-[scale] duration-500 ease-glide group-data-[hold]/plate:scale-100 group-data-[on]/plate:scale-100 group-data-[on]/plate:duration-[900ms] [.reduced_&]:scale-100";
  const edge =
    "pointer-events-none absolute bg-line transition-[scale] duration-500 ease-glide group-data-[on]/plate:delay-150 group-data-[on]/plate:duration-[1300ms] [.reduced_&]:scale-100";
  const across = "scale-x-0 group-data-[hold]/plate:scale-x-100 group-data-[on]/plate:scale-x-100";
  const down = "scale-y-0 group-data-[hold]/plate:scale-y-100 group-data-[on]/plate:scale-y-100";
  return (
    <>
      <span aria-hidden="true" className={`${edge} ${across} inset-x-2 top-0 h-px origin-left`} />
      <span aria-hidden="true" className={`${edge} ${down} inset-y-2 right-0 w-px origin-top`} />
      <span aria-hidden="true" className={`${edge} ${across} inset-x-2 bottom-0 h-px origin-right`} />
      <span aria-hidden="true" className={`${edge} ${down} inset-y-2 left-0 w-px origin-bottom`} />
      <span aria-hidden="true" className={`${tick} left-0 top-0 origin-top-left border-l border-t`} />
      <span aria-hidden="true" className={`${tick} right-0 top-0 origin-top-right border-r border-t group-data-[on]/plate:delay-[40ms]`} />
      <span aria-hidden="true" className={`${tick} bottom-0 right-0 origin-bottom-right border-b border-r group-data-[on]/plate:delay-[80ms]`} />
      <span aria-hidden="true" className={`${tick} bottom-0 left-0 origin-bottom-left border-b border-l group-data-[on]/plate:delay-[120ms]`} />
    </>
  );
}

function RunState({ on, reduced }: { on: boolean; reduced: boolean }) {
  if (reduced) return <span className="mono-label shrink-0 text-dim">Still frame</span>;
  return (
    <span className="mono-label flex shrink-0 items-center gap-2">
      {on ? (
        <span className="status-dot" aria-hidden="true" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-dim" aria-hidden="true" />
      )}
      <span className={on ? "text-fog" : "text-dim"}>{on ? "Running" : "Paused"}</span>
    </span>
  );
}

export default function PlateSlide({
  plate,
  index,
  on,
  reduced,
  children,
}: {
  plate: Plate;
  index: number;
  /** powered: the plate in focus while the deck is in view */
  on: boolean;
  reduced: boolean;
  /** the live visualization (fills the frame) */
  children: ReactNode;
}) {
  const num = `02.${index + 1}`;
  const titleId = `plate-${plate.key}`;

  return (
    <article
      data-plate={index}
      data-on={on ? "" : undefined}
      aria-labelledby={titleId}
      className={`group/plate relative w-[88vw] shrink-0 snap-center snap-always lg:h-full lg:w-full [.reduced_&]:h-auto [.reduced_&]:w-full ${DEEP}`}
    >
      <div className={`h-full lg:gutter [.reduced_&]:gutter ${DEEP}`}>
        <div
          className={`frame flex h-full flex-col lg:grid lg:grid-cols-12 lg:items-center lg:gap-x-6 lg:pb-[clamp(7.5rem,17.5vh,10rem)] lg:pt-[clamp(4.5rem,11vh,7rem)] [.reduced_&]:py-16 lg:[.reduced_&]:py-24 ${DEEP}`}
        >
          {/* text column: five layers, each a little further behind the last */}
          <div data-plate-text className={`relative lg:col-span-5 lg:pr-4 xl:pr-12 ${DEEP}`}>
            <p data-z="label" data-plate-label aria-hidden="true" className="flex items-center gap-4">
              <span className="mono-label tnum text-paper">{num}</span>
              <span className="h-px w-10 bg-line-strong md:w-14" />
              <span className="mono-label text-mute">{plate.label}</span>
            </p>
            <h3 data-z="statement" id={titleId} className="mt-5 text-title font-medium text-balance-safe lg:mt-8">
              <span className="sr-only">{`${num}, ${plate.label}. `}</span>
              <span data-plate-statement className="block">
                {plate.statement}
              </span>
            </h3>
            <div data-z="body" className="mt-5 lg:mt-6">
              <p data-plate-body className="max-w-[36ch] text-lead text-fog">
                {plate.body}
              </p>
            </div>
            <div data-z="eq" data-plate-eq className="mt-6 lg:mt-10">
              {/* the padding (cancelled by the margins) keeps tall glyphs inside
                  the box while the equation writes on through a mask */}
              <Equation
                name={plate.equation}
                className="-mx-[0.2em] -my-[0.6em] block w-fit max-w-[calc(100%+0.4em)] px-[0.2em] py-[0.6em] text-[1.45rem] leading-none text-paper sm:text-[1.7rem] lg:text-[length:clamp(1.5rem,2.75vw,2rem)]"
              />
            </div>
            <p
              data-z="hint"
              data-plate-hint
              className="mt-8 hidden items-baseline gap-3 lg:mt-10 lg:flex [.reduced_&]:flex"
            >
              <Hint plate={plate} />
            </p>
          </div>

          {/* the instrument: the frame nearest the lens, its caption just behind.
              In the carousel every slide is as tall as the tallest one and the
              figure takes whatever its text leaves, so captions line up across
              slides and no slide ends in a hole. */}
          <figure className={`mt-8 flex flex-1 flex-col lg:col-span-7 lg:col-start-6 lg:mt-0 lg:block ${DEEP}`}>
            <div
              data-z="figure"
              className="relative min-h-[max(20rem,min(60svh,34rem))] w-full flex-1 lg:h-[min(64vh,42rem)] lg:min-h-0 lg:flex-none"
            >
              <Frame />
              <div
                data-plate-viz
                className="absolute inset-0 opacity-45 transition-opacity duration-700 ease-glide group-data-[on]/plate:opacity-100 group-data-[on]/plate:duration-[1100ms] [.reduced_&]:opacity-100"
              >
                {children}
              </div>
            </div>
            <figcaption
              data-z="caption"
              data-plate-caption
              className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-1.5"
            >
              <span className="flex min-w-0 items-baseline gap-x-3">
                <span className="mono-label shrink-0 text-paper">{`Fig. 2.${index + 1}`}</span>
                <span className="mono-text hidden min-w-0 text-mute lg:inline">{plate.figure}</span>
              </span>
              <RunState on={on} reduced={reduced} />
              <span className="mono-text col-span-2 text-mute lg:hidden">{plate.figure}</span>
            </figcaption>
            <p className="mt-4 flex items-baseline gap-3 lg:hidden [.reduced_&]:hidden">
              <Hint plate={plate} />
            </p>
          </figure>
        </div>
      </div>
    </article>
  );
}

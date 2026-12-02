"use client";

/**
 * #ch-starscale: "Before". The first time the code had a client.
 *
 * Desktop (>= 1024px, motion allowed): the section is ~230vh tall and its
 * content frame is sticky (pinned) for the middle of it. Scroll scrubs FIG. 3.1:
 * a landing page drawn from brief to ship, where every pipeline stage is a
 * visible change on the sheet. The last stretch is stillness: the finished
 * drawing holds.
 * The way out belongs to the next scene (Evolution.tsx): the section is held
 * a little longer while the copy and the sheet go past the camera, and the
 * one thing that stays is the pipeline row, which becomes FIG. 3.2's line.
 * The `data-ss-*` hooks below are that scene's handles; the row itself is
 * never inside anything that moves.
 * Phones / tablets: no pin. Text first, then the figure, which builds itself
 * once when it scrolls into view (a phone-shaped sheet below 768px).
 * Reduced motion: the markup is the final drawing, fully built and shipped.
 *
 * Interaction: hover (or tap) a block on the sheet to inspect its spec in the
 * figure readout.
 */
import { Fragment, useRef, type CSSProperties } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { env, useFinePointer } from "@/lib/hooks";
import { building } from "@/content/story";
import Scramble from "@/components/ui/Scramble";
import SplitReveal from "@/components/ui/SplitReveal";
import Blueprint from "./Blueprint";
import Scrim from "./Scrim";
import { SHEETS, type BlockId } from "./sheets";
import { buildBlueprintTimeline, stageAt, T_LANDED } from "./blueprintTimeline";
import { HANDOFF_VH } from "./handoff";

const copy = building.starscale;
const STAGES = copy.pipeline;
const pad = (n: number) => String(n).padStart(2, "0");
const stageText = (s: number) => (s < 0 ? `00 / ${pad(STAGES.length)} · —` : `${pad(s + 1)} / ${pad(STAGES.length)} · ${STAGES[s]}`);
const FINAL_STAGE = STAGES.length - 1;
const DECODE = "0123456789/<>_-+ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Four 8px L-shaped corner ticks: the instrument frame. */
function Ticks() {
  const base = "pointer-events-none absolute h-2 w-2 border-line-strong";
  return (
    <>
      <span aria-hidden="true" className={`${base} left-0 top-0 border-l border-t`} />
      <span aria-hidden="true" className={`${base} right-0 top-0 border-r border-t`} />
      <span aria-hidden="true" className={`${base} bottom-0 left-0 border-b border-l`} />
      <span aria-hidden="true" className={`${base} bottom-0 right-0 border-b border-r`} />
    </>
  );
}

export default function Starscale() {
  const root = useRef<HTMLElement>(null);
  const roText = useRef<HTMLSpanElement>(null);
  const roLive = useRef<HTMLSpanElement>(null);
  /** what the readout shows when nothing is being inspected */
  const stageRef = useRef(FINAL_STAGE);
  const inspected = useRef<{ svg: SVGSVGElement; id: BlockId } | null>(null);
  /** pointer type of the last press: taps inspect on click, so a scroll that
   *  starts on the sheet never toggles anything */
  const pressType = useRef("mouse");
  const fine = useFinePointer();

  /* ------------------------------------------------------------ readout */
  /** write the figure readout; decodes (scramble) when motion is allowed */
  const setReadout = (text: string, animate: boolean, duration = 0.45) => {
    const el = roText.current;
    if (!el) return;
    gsap.killTweensOf(el);
    if (!animate || env.reducedMotion()) {
      el.textContent = text;
      return;
    }
    gsap.to(el, { duration, ease: "none", scrambleText: { text, chars: DECODE, speed: 0.9, revealDelay: 0.05 } });
  };

  const writeStage = (s: number, animate = true) => {
    stageRef.current = s;
    if (inspected.current) return;
    setReadout(stageText(s), animate);
    // display, not visibility: the readout has a line of its own, so its plate
    // may change width, and should hug the text rather than a hidden "live"
    if (roLive.current) roLive.current.style.display = s === FINAL_STAGE ? "" : "none";
  };

  /* ---------------------------------------------------------- inspection */
  const inspect = (svg: SVGSVGElement | null, id: BlockId | null) => {
    const prev = inspected.current;
    if (prev && (prev.svg !== svg || prev.id !== id)) {
      const hl = prev.svg.querySelector<SVGElement>(`[data-bp="hl"][data-block="${prev.id}"]`);
      if (hl) hl.style.opacity = "0";
    }
    if (!svg || !id) {
      inspected.current = null;
      writeStage(stageRef.current);
      return;
    }
    inspected.current = { svg, id };
    const hl = svg.querySelector<SVGElement>(`[data-bp="hl"][data-block="${id}"]`);
    if (hl) hl.style.opacity = "1";
    const sheet = svg.dataset.sheet === "phone" ? SHEETS.phone : SHEETS.desktop;
    const block = sheet.blocks.find((b) => b.id === id);
    if (block) setReadout(`${block.id} · ${sheet.pagePx} × ${block.hPx} · ${block.span}`, true, 0.3);
    if (roLive.current) roLive.current.style.display = "none";
  };

  const hitFrom = (target: EventTarget | null) => {
    const el = target instanceof Element ? target.closest<SVGElement>('[data-bp="hit"]') : null;
    const svg = el?.closest("svg") as SVGSVGElement | null;
    return { svg: svg ?? null, id: (el?.dataset.block as BlockId | undefined) ?? null };
  };

  /* ----------------------------------------------------------- motion */
  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      const mm = gsap.matchMedia();
      mm.add(
        {
          pinned: "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
          flow: "(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)",
          wide: "(min-width: 768px)",
        },
        (ctx) => {
          const { pinned, flow, wide } = ctx.conditions as Record<string, boolean>;
          if (!pinned && !flow) return;
          const sheet = wide ? SHEETS.desktop : SHEETS.phone;
          const svg = section.querySelector<SVGSVGElement>(`svg[data-sheet="${sheet.id}"]`);
          const pipe = section.querySelector<HTMLElement>("[data-pipe]");
          if (!svg) return;

          const tl = buildBlueprintTimeline(svg, sheet, pipe);
          let last = -2;
          const sync = () => {
            const s = stageAt(tl.time());
            if (s !== last) {
              last = s;
              writeStage(s);
            }
          };
          tl.eventCallback("onUpdate", sync);
          tl.pause(0);
          sync();

          if (pinned) {
            // the drawing is done where the evolution scene takes over (its top
            // reaching the top of the viewport), not where this section ends
            const next = document.getElementById("ch-evolution");
            ScrollTrigger.create({
              trigger: section,
              start: "top 35%",
              ...(next ? { endTrigger: next, end: "top top" } : { end: "bottom bottom" }),
              scrub: 0.8,
              animation: tl,
            });
          } else {
            const fig = section.querySelector("figure");
            // context-safe: the tween is recorded in (and reverted with) this context
            const play = ctx.add("play", () => {
              tl.tweenFromTo(0, T_LANDED, { duration: 5.4, ease: "none" });
            });
            ScrollTrigger.create({
              trigger: fig ?? section,
              start: "top 70%",
              once: true,
              onEnter: () => play(),
            });
          }

          return () => {
            // reverted to the final drawing: make the readout agree
            writeStage(FINAL_STAGE, false);
          };
        },
      );
    },
    { scope: root },
  );

  return (
    <section
      id="ch-starscale"
      ref={root}
      aria-labelledby="starscale-name"
      style={{ "--ss-hold": `${230 + HANDOFF_VH}vh` } as CSSProperties}
      className="relative lg:motion-safe:h-[230vh] lg:motion-safe:overflow-x-clip lg:motion-safe:[.js_&]:h-(--ss-hold)"
    >
      <div
        data-ss-frame=""
        className="gutter relative py-24 md:py-32 lg:motion-safe:sticky lg:motion-safe:top-0 lg:motion-safe:flex lg:motion-safe:h-screen lg:motion-safe:items-center lg:motion-safe:py-0 lg:motion-safe:pt-16"
      >
        <div className="frame grid grid-cols-12 gap-x-4 gap-y-16 md:gap-x-6 lg:items-center">
          {/* ------------------------------------------------ text */}
          <div data-ss-out="text" className="col-span-12 md:col-span-9 lg:col-span-5">
            <div className="-ml-2 flex w-fit items-center gap-4 bg-void/70 px-2 py-1 text-mute">
              <span className="mono-label tnum text-paper">03.1</span>
              <span aria-hidden="true" className="h-px w-10 bg-line-strong md:w-16" />
              <Scramble className="mono-label">{copy.eyebrow}</Scramble>
            </div>
            <SplitReveal
              as="h3"
              id="starscale-name"
              className="mt-7 text-display font-medium"
              type="chars"
              variant="rise"
              stagger={0.035}
            >
              {copy.name}
            </SplitReveal>
            <p className="mono-label -ml-[0.3em] mt-5 text-mute">
              <Scrim>{copy.kind}</Scrim>
            </p>
            <div className="-ml-[0.3em] mt-10 max-w-[40ch] space-y-5 text-lead md:mt-12">
              <p className="text-fog">
                <Scrim>{copy.body[0]}</Scrim>
              </p>
              <p className="text-paper">
                <Scrim>{copy.body[1]}</Scrim>
              </p>
            </div>
            <dl className="-ml-[0.3em] mt-9 grid max-w-[46ch] grid-cols-[auto_1fr] items-baseline gap-x-5 gap-y-2.5">
              {copy.facts.map((f) => (
                <Fragment key={f.label}>
                  <dt className="mono-label text-mute">
                    <Scrim tone="firm">{f.label}</Scrim>
                  </dt>
                  <dd className="mono-text text-paper">
                    <Scrim tone="firm">{f.value}</Scrim>
                  </dd>
                </Fragment>
              ))}
            </dl>
          </div>

          {/* ------------------------------------------------ figure */}
          <figure
            className="col-span-12 lg:col-span-7 lg:col-start-6 lg:w-full lg:motion-safe:ml-auto lg:motion-safe:max-w-[calc((100vh-20.5rem)*1.56)]"
          >
            <div className="relative px-3 pb-4 pt-5 md:px-6 md:pb-5 md:pt-7">
              {/* the plate is a layer of its own, so it can leave without the row */}
              <div data-ss-out="plate" aria-hidden="true" className="absolute inset-0 bg-void/80">
                <Ticks />
              </div>
              <div
                data-ss-out="sheet"
                className="relative"
                data-cursor="crosshair"
                onPointerOver={(e) => {
                  if (e.pointerType !== "mouse") return;
                  const { svg, id } = hitFrom(e.target);
                  inspect(svg, id);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === "mouse") inspect(null, null);
                }}
                onPointerDown={(e) => {
                  pressType.current = e.pointerType;
                }}
                onClick={(e) => {
                  if (pressType.current === "mouse") return;
                  const { svg, id } = hitFrom(e.target);
                  const same = inspected.current && inspected.current.id === id && inspected.current.svg === svg;
                  inspect(same ? null : svg, same ? null : id);
                }}
              >
                <Blueprint sheet={SHEETS.desktop} className="hidden h-auto w-full md:block" />
                <Blueprint sheet={SHEETS.phone} className="mx-auto h-auto w-full max-w-[26rem] md:hidden" />
              </div>

              {/* the pipeline: the figure's time axis */}
              <ol
                data-pipe=""
                aria-label="Pipeline"
                className="relative mt-5 grid grid-cols-5 border-t border-transparent pt-5 md:mt-6"
              >
                <span data-ss-out="rule" aria-hidden="true" className="absolute inset-x-0 -top-px h-px bg-line" />
                <span
                  aria-hidden="true"
                  data-pipe-track=""
                  className="absolute left-[10%] right-[10%] top-[calc(1.25rem+3.5px)] h-px bg-line-strong"
                />
                <span
                  aria-hidden="true"
                  data-pipe-fill=""
                  className="absolute left-[10%] right-[10%] top-[calc(1.25rem+3.5px)] h-px origin-left bg-violet"
                />
                {STAGES.map((label, i) => (
                  <li key={label} className="relative flex flex-col items-center gap-2 text-center">
                    <span data-pipe-node="" aria-hidden="true" className="relative block h-2 w-2 border border-violet bg-violet" />
                    <span data-pipe-index="" className="mono-label tnum mt-1 text-dim">
                      {pad(i + 1)}
                    </span>
                    <span
                      data-pipe-label=""
                      className="font-mono text-[10px] uppercase leading-snug tracking-[0.06em] text-paper md:text-[11px] md:tracking-[0.08em]"
                    >
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {/* The readout keeps a line of its own: an inspected block's spec is
                longer than the stage label, and wrapping it in beside the caption
                would resize the figure (and, pinned + centred, shift the sheet
                under the pointer) on every hover. */}
            <figcaption id="fig-3-1" data-ss-out="caption" className="mt-3 flex flex-col items-start gap-y-0.5">
              <span className="mono-label -ml-[0.3em] leading-[1.9] text-mute">
                <Scrim tone="firm">
                  <span className="text-paper">Fig. 3.1</span> · A page, from brief to ship.{" "}
                  <span className="text-dim">{fine ? "Hover a block to inspect it." : "Tap a block to inspect it."}</span>
                </Scrim>
              </span>
              <span className="mono-label -ml-[0.3em] leading-[1.9] text-fog" aria-hidden="true">
                <Scrim tone="firm" className="inline-flex items-center gap-3">
                  <span ref={roText} className="tnum">
                    {stageText(FINAL_STAGE)}
                  </span>
                  <span ref={roLive} className="inline-flex items-center gap-2 text-signal">
                    <span className="status-dot" />
                    live
                  </span>
                </Scrim>
              </span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

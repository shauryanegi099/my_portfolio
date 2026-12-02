"use client";

/**
 * The FIG. 3.1 choreography: one GSAP timeline in abstract time units that is
 * either scrubbed by scroll (desktop, pinned) or played once (phones/tablets).
 *
 * The drawing IS the pipeline. Each stage of `building.starscale.pipeline`
 * owns a visible change on the sheet:
 *   01 Brief      the page frame and its overall dimension
 *   02 Wireframe  block by block: separators, details, height callouts
 *   03 Design     tone-stepped fills, solid type, the one violet accent
 *   04 Build      a scan line passes top to bottom; the grid is consumed,
 *                 component tags appear as each block is "compiled"
 *   05 Ship       the readout goes live (signal green)
 *
 * The markup is the final state; every tween here is a fromTo (or a `to`
 * after one) so reverse scrubbing is exact and reverting restores the final
 * drawing for reduced motion.
 */
import { gsap } from "@/lib/gsap";
import { TONE, pageHeightPx, type Sheet } from "./sheets";

/** Stage start times (units): Brief, Wireframe, Design, Build, Ship. */
export const STAGE_T = [0, 1.1, 4.35, 5.95, 7.7] as const;
/** Everything has landed. */
export const T_LANDED = 8.3;
/** Total including the closing stillness (scrubbed mode only). */
export const T_TOTAL = 9.8;

const SCAN = 1.55;

/** inverse of sine.inOut, so tags can be timed to the moment the scan reaches them */
const invSineInOut = (e: number) => Math.acos(1 - 2 * Math.min(1, Math.max(0, e))) / Math.PI;

export function stageAt(time: number): number {
  if (time <= 0.001) return -1;
  let s = 0;
  for (let i = 0; i < STAGE_T.length; i++) if (time >= STAGE_T[i]) s = i;
  return s;
}

export function buildBlueprintTimeline(
  svg: SVGSVGElement,
  sheet: Sheet,
  pipe: HTMLElement | null,
  onScan?: (px: number) => void,
) {
  const $ = <T extends Element = SVGElement>(sel: string, root: ParentNode = svg) => root.querySelector<T>(sel);
  const $$ = <T extends Element = SVGElement>(sel: string, root: ParentNode = svg) =>
    Array.from(root.querySelectorAll<T>(sel));

  const { frame } = sheet;
  const bottom = frame.y + frame.h;
  const totalPx = pageHeightPx(sheet);
  const tl = gsap.timeline({ defaults: { ease: "glide" } });

  /* ---------------------------------------------------------- 01 BRIEF */
  const frameEl = $('[data-bp="frame"]');
  if (frameEl) tl.fromTo(frameEl, { drawSVG: "0%" }, { drawSVG: "100%", duration: 1.0, ease: "power2.inOut" }, 0);
  const dimTop = $('[data-bp="dim-top"]');
  if (dimTop) {
    tl.fromTo($$("[data-draw]", dimTop), { drawSVG: "50% 50%" }, { drawSVG: "0% 100%", duration: 0.7 }, 0.35);
    tl.fromTo($$('[data-bp="dimlabel"]', dimTop), { opacity: 0 }, { opacity: 1, duration: 0.35, ease: "power1.out" }, 0.75);
  }
  // construction grid drops in, column by column
  tl.fromTo(
    $$('[data-bp="col"]'),
    { scaleY: 0, transformOrigin: "50% 0%" },
    { scaleY: 1, duration: 0.75, stagger: 0.03, ease: "power3.out" },
    0.55,
  );

  /* ------------------------------------------------------ 02 WIREFRAME */
  sheet.blocks.forEach((b, i) => {
    const t0 = STAGE_T[1] + i * 0.78;
    const group = $(`[data-bp="block"][data-block="${b.id}"]`);
    const sep = group && $('[data-bp="sep"]', group);
    const details = group ? $$('[data-bp="detail"] [data-draw]', group) : [];
    const dim = $(`[data-bp="dim"][data-block="${b.id}"]`);
    const imgLabels = $$(`[data-bp="imglabel"][data-block="${b.id}"]`);

    if (sep) tl.fromTo(sep, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.6, ease: "power2.inOut" }, t0);
    if (details.length)
      tl.fromTo(details, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.55, stagger: 0.04 }, t0 + 0.1);
    if (dim) {
      tl.fromTo($$("[data-draw]", dim), { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.45 }, t0 + 0.18);
      tl.fromTo($$('[data-bp="dimlabel"]', dim), { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power1.out" }, t0 + 0.42);
    }
    if (imgLabels.length) tl.fromTo(imgLabels, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power1.out" }, t0 + 0.5);
  });

  /* --------------------------------------------------------- 03 DESIGN */
  const T3 = STAGE_T[2];
  const page = $('[data-bp="page"]');
  if (page) tl.fromTo(page, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" }, T3);
  tl.fromTo($$('[data-bp="fill"]'), { opacity: 0 }, { opacity: 1, duration: 0.6, stagger: 0.14, ease: "power2.out" }, T3 + 0.08);
  tl.fromTo($$('[data-bp="solid"]'), { opacity: 0 }, { opacity: 1, duration: 0.65, stagger: 0.14, ease: "power2.out" }, T3 + 0.28);
  tl.fromTo($$('[data-bp="x"]'), { opacity: 1 }, { opacity: 0, duration: 0.45, ease: "power1.out" }, T3 + 0.3);
  tl.fromTo($$('[data-bp="detail"]'), { opacity: 1 }, { opacity: 0.3, duration: 0.6, ease: "power1.out" }, T3 + 0.4);
  const grid = $('[data-bp="grid"]');
  if (grid) tl.fromTo(grid, { opacity: 1 }, { opacity: 0.6, duration: 0.6, ease: "power1.out" }, T3 + 0.2);

  /* ---------------------------------------------------------- 04 BUILD */
  const T4 = STAGE_T[3];
  const scan = $('[data-bp="scan"]');
  const clip = $('[data-bp="clip"]');
  if (clip)
    tl.fromTo(
      clip,
      { attr: { y: frame.y, height: frame.h } },
      { attr: { y: bottom, height: 0 }, duration: SCAN, ease: "sine.inOut" },
      T4,
    );
  if (scan) {
    const label = $('[data-bp="scanlabel"]', scan);
    let lastPx = -1;
    tl.fromTo(scan, { opacity: 0 }, { opacity: 1, duration: 0.15, ease: "none" }, T4);
    tl.fromTo(
      scan,
      { y: frame.y },
      {
        y: bottom,
        duration: SCAN,
        ease: "sine.inOut",
        onUpdate: () => {
          const y = Number(gsap.getProperty(scan, "y"));
          const px = Math.round(((y - frame.y) / frame.h) * totalPx);
          if (px !== lastPx) {
            lastPx = px;
            if (label) label.textContent = `y ${String(px).padStart(4, "0")}`;
            onScan?.(px);
          }
        },
      },
      T4,
    );
    tl.to(scan, { opacity: 0, duration: 0.2, ease: "none" }, T4 + SCAN - 0.08);
  }
  sheet.blocks.forEach((b) => {
    const tag = $(`[data-bp="tag"][data-block="${b.id}"]`);
    if (!tag) return;
    const at = T4 + SCAN * invSineInOut((b.r.y + 2 - frame.y) / frame.h);
    tl.fromTo(tag, { opacity: 0, x: -6 }, { opacity: 1, x: 0, duration: 0.4, ease: "power2.out" }, at);
  });

  /* ---------------------------------------------------- PIPELINE (HTML) */
  if (pipe) {
    const nodes = $$<HTMLElement>("[data-pipe-node]", pipe);
    const labels = $$<HTMLElement>("[data-pipe-label]", pipe);
    const fill = $<HTMLElement>("[data-pipe-fill]", pipe);
    STAGE_T.forEach((t, i) => {
      if (nodes[i])
        tl.fromTo(
          nodes[i],
          { backgroundColor: TONE.void, borderColor: TONE.dim },
          { backgroundColor: TONE.violet, borderColor: TONE.violet, duration: 0.22, ease: "power2.out" },
          t,
        );
      if (labels[i]) tl.fromTo(labels[i], { color: TONE.dim }, { color: TONE.paper, duration: 0.22, ease: "power2.out" }, t);
    });
    if (fill) {
      tl.fromTo(fill, { scaleX: 0 }, { scaleX: 0.25, duration: 0.7, ease: "power2.inOut" }, STAGE_T[1] - 0.7);
      for (let i = 2; i < STAGE_T.length; i++) {
        tl.to(fill, { scaleX: i / 4, duration: 0.7, ease: "power2.inOut" }, STAGE_T[i] - 0.7);
      }
    }
  }

  // closing stillness (scrubbed mode maps the hold onto scroll)
  tl.to({}, { duration: T_TOTAL - tl.duration() > 0 ? T_TOTAL - tl.duration() : 0.001 }, ">");

  return tl;
}

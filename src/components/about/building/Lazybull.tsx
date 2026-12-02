"use client";

/**
 * #ch-lazybull: "Now". The climax of the page.
 *
 * Desktop (>= 1024px, motion allowed): a 463vh section whose 100vh frame is
 * sticky (pinned) while one scrubbed timeline plays three phases over the
 * stage's Monte Carlo film. The camera keeps going down a layer: every phase
 * arrives from further back and leaves toward, and past, the lens.
 *   1  Title    arrives from depth through the loop of FIG. 3.2 (the evolution
 *               scene is still pinned behind it, its ring passing the camera),
 *               then gains weight 300 -> 700 in a wave while its tracking
 *               tightens. Conviction, by scroll. It leaves through the lens.
 *   2  System   FIG. 3.3 settles in from behind the name and draws itself edge
 *               by edge; packets circulate the loop (only while this phase is
 *               on screen); body + the GBM equation rise in while the diagram
 *               is still drawing, so the copy is at full colour for the whole
 *               of the phase's rest. It leaves through the lens too.
 *   3  Insight  the statement comes forward and resolves out of blur as the
 *               film collapses into a distribution; the letterbox closes
 *               (stageBus.matte) for as long as it holds, and
 *               stageBus.pulse(0.7) fires as it lands.
 * Phones / tablets: no pin. The phases stack, each with its own entrance.
 * Reduced motion: final states (bold name, drawn diagram, visible insight).
 *
 * Readability over the film: on desktop a full-bleed void band (solid,
 * partial opacity, hairline edges) carries the diagram and a lighter strip
 * carries the copy under it; small copy sits on <Scrim> line masks and the
 * large type relies on scale and placement. The synthetic-data disclaimer is
 * the honesty line, so it gets a solid plate of its own: the distribution
 * plume runs straight through it on phones.
 *
 * Live readouts (DOM writes only): the name's mean `wght` while it animates,
 * and the number of completed iterations of the packet loop.
 */
import { Fragment, useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { building } from "@/content/story";
import { PROJECTS } from "@/content/projects";
import { Equation } from "@/components/ui/Equation";
import { stageBus } from "@/components/about/stage/stageBus";
import SystemDiagram from "./SystemDiagram";
import Scrim from "./Scrim";
import { createPacketLoop } from "./packetLoop";

const lb = building.lazybull;
const STATUS = PROJECTS.find((p) => p.id === "lazybull")?.status ?? "";

/** "Lazybull Quant Master" -> [["Lazybull"], ["Quant", "Master"]] */
const NAME_WORDS = lb.name.split(" ");
const NAME_LINES = [NAME_WORDS.slice(0, 1), NAME_WORDS.slice(1)].filter((l) => l.length);

/** "A strategy isn't a number. It's a distribution." -> one line per sentence */
const INSIGHT = (lb.insight.match(/[^.]+\.?\s*/g) ?? [lb.insight]).map((s) => s.trim()).filter(Boolean);
const WORD_COUNT = INSIGHT.reduce((a, s) => a + s.split(" ").length, 0);
/** words with their running index; the last word carries the accent */
const INSIGHT_WORDS = (() => {
  let idx = 0;
  return INSIGHT.map((sentence) => sentence.split(" ").map((w) => ({ w, accent: idx++ === WORD_COUNT - 1 })));
})();

/** "Everything I care about, in one system." -> two deliberate lines */
const LEAD = (() => {
  const i = lb.lead.indexOf(", ");
  return i > 0 ? [lb.lead.slice(0, i + 1), lb.lead.slice(i + 2)] : [lb.lead];
})();

/* Host Grotesk's variable weight axis, as the readout presents it */
const WGHT_MIN = 300;
const WGHT_MAX = 800;
const WGHT_FROM = 300;
const WGHT_TO = 700;

const PINNED = "(min-width: 1024px) and (prefers-reduced-motion: no-preference)";
const FLOW = "(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)";

/**
 * Scrubbed timeline marks (abstract units; the whole timeline maps onto the
 * pin, ~33vh per unit). The first 0.7 is the arrival through the loop.
 */
const T = {
  arrive: 0.85,
  weight: 0.75,
  titleOut: 3.45,
  sysIn: 4.0,
  edges: 4.45,
  edgeStep: 0.3,
  /** body + equation: in by the time the last node lands, held to sysOut */
  copy: 4.9,
  feedback: 6.0,
  packetsFrom: 6.65,
  sysOut: 7.95,
  insight: 8.4,
  wordStagger: 0.1,
  wordDur: 0.75,
} as const;
/** every layer of the title scales about this point: where the name sits */
const VANISH = "27% 76%";
const T_LAND = T.insight + T.wordStagger * (WORD_COUNT - 1) + T.wordDur;

export default function Lazybull() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      const one = <E extends Element = HTMLElement>(sel: string, scope: ParentNode = section) =>
        scope.querySelector<E>(sel);
      const all = <E extends Element = HTMLElement>(sel: string, scope: ParentNode = section) =>
        Array.from(scope.querySelectorAll<E>(sel));

      const mm = gsap.matchMedia();
      mm.add({ pinned: PINNED, flow: FLOW }, (ctx) => {
        const { pinned, flow } = ctx.conditions as Record<string, boolean>;
        if (!pinned && !flow) return;

        const chars = all("[data-lb-char]");
        const lines = all("[data-lb-line]");
        const kind = one("[data-lb-kind]");
        const lead = one("[data-lb-lead]");
        const intro = [kind, lead].filter((el): el is HTMLElement => !!el);
        const words = all("[data-lb-word]");
        const disclaimer = one("[data-lb-disclaimer]");
        const diagram = one<HTMLElement>(pinned ? '[data-sd="h"]' : '[data-sd="v"]');
        if (!diagram) return;
        const edges = [0, 1, 2, 3, 4].map((i) => one<SVGPathElement>(`[data-sd-edge="${i}"]`, diagram));
        const fbEdge = one<SVGPathElement>('[data-sd-edge="fb"]', diagram);
        const nodes = all<SVGRectElement>("[data-sd-node]", diagram);
        const items = all("[data-sd-item]", diagram);
        const fbLabel = one("[data-sd-fblabel]", diagram);

        // live readouts (DOM writes only, never React state)
        const wghtVal = one("[data-lb-wght-val]");
        const wghtFill = one("[data-lb-wght-fill]");
        const iterEls = all("[data-lb-iter]");
        let lastW = -1;
        const writeWeight = (w: number) => {
          const r = Math.round(w);
          if (r === lastW) return;
          lastW = r;
          if (wghtVal) wghtVal.textContent = String(r);
          if (wghtFill) wghtFill.style.transform = `scaleX(${(r - WGHT_MIN) / (WGHT_MAX - WGHT_MIN)})`;
        };
        const ease = gsap.parseEase("power2.inOut");
        /** mean weight of the name at time t for a staggered 300 -> 700 wave */
        const meanWeight = (t: number, start: number, each: number, dur: number) => {
          if (!chars.length) return WGHT_TO;
          let sum = 0;
          for (let i = 0; i < chars.length; i++) {
            const p = Math.min(1, Math.max(0, (t - start - i * each) / dur));
            sum += WGHT_FROM + (WGHT_TO - WGHT_FROM) * ease(p);
          }
          return sum / chars.length;
        };
        let iteration = 0;
        const loop = createPacketLoop(diagram, () => {
          iteration++;
          const label = `iteration ${String(iteration).padStart(2, "0")}`;
          iterEls.forEach((el) => (el.textContent = label));
        });

        if (pinned) {
          /* --------------------------------------------- scrubbed film */
          const title = one('[data-lb-phase="title"]');
          const sys = one('[data-lb-phase="system"]');
          const ins = one('[data-lb-phase="insight"]');
          const head = one("[data-lb-head]");
          const headName = one("[data-lb-headname]");
          const figure = one("[data-lb-figure]");
          const statement = one("[data-lb-insight]");
          const band = one("[data-lb-band]");
          const strip = one("[data-lb-strip]");
          const caption = one("[data-lb-caption]");
          const body = all("[data-lb-body] > *");
          const eq = one("[data-lb-eq]");

          const tl = gsap.timeline({ defaults: { ease: "none" } });
          const each = 1.1 / Math.max(1, chars.length - 1);

          // 0 · arrival: the frame is empty while it travels up over the
          // evolution scene; pinned, the name comes forward out of the loop
          // that scene is flying through, the smaller type a layer behind it
          tl.fromTo(
            title,
            { autoAlpha: 0, scale: 0.78, filter: "blur(14px)", transformOrigin: VANISH },
            { autoAlpha: 1, scale: 1, filter: "blur(0px)", duration: T.arrive, ease: "power2.out" },
            0,
          );
          tl.fromTo(intro, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.1, ease: "power2.out" }, 0.35);
          tl.fromTo(head, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: "power1.out" }, 0.2);

          // 1 · weight wave + tracking
          tl.fromTo(
            chars,
            { fontWeight: WGHT_FROM },
            {
              fontWeight: WGHT_TO,
              duration: 1,
              ease: "power2.inOut",
              stagger: { each },
            },
            T.weight,
          );
          tl.fromTo(
            lines,
            { letterSpacing: "-0.015em" },
            { letterSpacing: "-0.055em", duration: 2.1, ease: "power1.inOut" },
            T.weight,
          );
          // … and out through the lens: the small type goes first (it is furthest
          // back, and would cross the header row on its way out), then the name
          // comes at the camera and passes
          tl.to(intro, { autoAlpha: 0, duration: 0.18, ease: "power1.in" }, T.titleOut - 0.05);
          tl.to(title, { scale: 2.3, duration: 0.75, ease: "power2.in" }, T.titleOut);
          tl.to(title, { autoAlpha: 0, filter: "blur(12px)", duration: 0.4, ease: "power1.in" }, T.titleOut + 0.35);
          tl.fromTo(headName, { autoAlpha: 0, x: -10 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: "power2.out" }, T.titleOut + 0.4);

          // 2 · system: the diagram was behind the name; it settles forward as it draws
          tl.fromTo(sys, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, T.sysIn);
          if (figure)
            tl.fromTo(
              figure,
              { scale: 0.9, transformOrigin: "50% 50%" },
              { scale: 1, duration: 1.5, ease: "power2.out" },
              T.sysIn,
            );
          tl.fromTo(band, { scaleY: 0 }, { scaleY: 1, duration: 0.55, ease: "power3.out" }, T.sysIn + 0.03);
          if (nodes[0])
            tl.fromTo(nodes[0], { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.25, ease: "power3.out" }, T.edges - 0.08);
          if (items[0]) tl.fromTo(items[0], { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.35, ease: "power2.out" }, T.edges - 0.05);
          edges.forEach((edge, i) => {
            const at = T.edges + i * T.edgeStep;
            if (edge) tl.fromTo(edge, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.32, ease: "power1.inOut" }, at);
            const n = nodes[i + 1];
            const it = items[i + 1];
            if (n) tl.fromTo(n, { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.25, ease: "power3.out" }, at + 0.27);
            if (it) tl.fromTo(it, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.35, ease: "power2.out" }, at + 0.3);
          });
          // the copy rises under the diagram as its third node lands: at full
          // colour well before the loop closes, and for the phase's whole rest
          if (strip) tl.fromTo(strip, { scaleY: 0 }, { scaleY: 1, duration: 0.45, ease: "power3.out" }, T.copy - 0.15);
          if (body.length)
            tl.fromTo(body, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.16, ease: "power2.out" }, T.copy);
          if (eq) tl.fromTo(eq, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: "power2.out" }, T.copy + 0.3);
          if (fbEdge) tl.fromTo(fbEdge, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.65, ease: "power1.inOut" }, T.feedback);
          if (fbLabel) tl.fromTo(fbLabel, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: "power1.out" }, T.feedback + 0.45);
          if (caption) tl.fromTo(caption, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: "power1.out" }, T.feedback + 0.5);
          // the whole instrument comes at the camera and is gone
          tl.to(sys, { scale: 1.32, transformOrigin: "50% 46%", duration: 0.5, ease: "power2.in" }, T.sysOut);
          tl.to(sys, { autoAlpha: 0, duration: 0.3, ease: "power1.in" }, T.sysOut + 0.2);

          // 3 · insight: from behind the diagram, resolving as it comes forward
          tl.fromTo(ins, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05 }, T.insight - 0.05);
          if (statement)
            tl.fromTo(
              statement,
              { scale: 0.86, transformOrigin: "0% 50%" },
              { scale: 1, duration: T_LAND - T.insight + 0.3, ease: "power2.out" },
              T.insight,
            );
          tl.fromTo(
            words,
            { autoAlpha: 0, y: 22, filter: "blur(14px)" },
            { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: T.wordDur, stagger: T.wordStagger, ease: "power2.out" },
            T.insight,
          );
          if (disclaimer)
            tl.fromTo(disclaimer, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power2.out" }, T_LAND - 0.1);
          // closing stillness before the pin releases
          tl.to({}, { duration: 1.1 }, ">");

          let st: ScrollTrigger | null = null;
          let matteOn = 0;
          /** one shockwave per landing: re-armed only once the scrub has gone
           *  back before the insight, so idling around the landing point (or
           *  the damped scrub settling across it) never fires a second one */
          let armed = true;
          let packetsOn = false;
          const syncPackets = () => {
            const t = tl.time();
            const on = !!st?.isActive && t >= T.packetsFrom && t <= T.sysOut + 0.1;
            if (on !== packetsOn) {
              packetsOn = on;
              // rewound when it stops: no packet is left standing on an edge
              // while the diagram un-draws on the way back up
              if (on) loop?.play();
              else loop?.pause(0);
            }
            // the cinema matte: closed while the insight holds, open the moment
            // the scrub leaves it in either direction (or the pin lets go)
            const matte = st?.isActive && t >= T.insight - 0.15 ? 1 : 0;
            if (matte !== matteOn) stageBus.matte = matteOn = matte;
          };
          tl.eventCallback("onUpdate", () => {
            const t = tl.time();
            writeWeight(meanWeight(t, T.weight, each, 1));
            // the insight lands: one shockwave through the distribution
            if (t < T.insight) armed = true;
            else if (armed && t >= T_LAND) {
              armed = false;
              // crossing while the pin is inactive (a fast fling past the
              // section) disarms silently: nobody is there to see it land
              if (st?.isActive) stageBus.pulse(0.7);
            }
            syncPackets();
          });

          st = ScrollTrigger.create({
            trigger: section,
            start: "top top",
            end: "bottom bottom",
            scrub: 1,
            animation: tl,
            onToggle: syncPackets,
          });
          armed = tl.time() < T_LAND;
          writeWeight(meanWeight(tl.time(), T.weight, each, 1));
          ctx.add(() => () => {
            if (matteOn) stageBus.matte = 0;
          });
        }

        if (flow) {
          /* ------------------------------------------------ 1 · title */
          const name = one("[data-lb-name]");
          gsap
            .timeline({
              defaults: { ease: "glide" },
              scrollTrigger: { trigger: name ?? section, start: "top 88%", once: true },
            })
            .fromTo(chars, { yPercent: 118 }, { yPercent: 0, duration: 1.2, stagger: 0.03 }, 0)
            .fromTo(
              chars,
              { fontWeight: WGHT_FROM },
              {
                fontWeight: WGHT_TO,
                duration: 1,
                stagger: 0.045,
                ease: "power2.inOut",
                onUpdate: function (this: gsap.core.Tween) {
                  writeWeight(meanWeight(this.time(), 0, 0.045, 1));
                },
              },
              0.6,
            )
            .fromTo(lines, { letterSpacing: "-0.015em" }, { letterSpacing: "-0.055em", duration: 1.6, ease: "power1.inOut" }, 0.6);
          writeWeight(WGHT_FROM);
          gsap.fromTo(
            intro,
            { autoAlpha: 0, y: 14 },
            {
              autoAlpha: 1,
              y: 0,
              duration: 1.1,
              stagger: 0.12,
              ease: "glide",
              scrollTrigger: { trigger: kind ?? section, start: "top 90%", once: true },
            },
          );

          /* ----------------------------------------------- 2 · system */
          let drawn = false;
          let visible = false;
          const syncPackets = () => {
            if (drawn && visible) loop?.play();
            else loop?.pause();
          };
          const sysTl = gsap.timeline({
            defaults: { ease: "power2.out" },
            scrollTrigger: { trigger: diagram, start: "top 78%", once: true },
            onComplete: () => {
              drawn = true;
              syncPackets();
            },
          });
          if (nodes[0]) sysTl.fromTo(nodes[0], { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.3 }, 0);
          if (items[0]) sysTl.fromTo(items[0], { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, duration: 0.5 }, 0.05);
          edges.forEach((edge, i) => {
            const at = 0.15 + i * 0.3;
            if (edge) sysTl.fromTo(edge, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.34, ease: "power1.inOut" }, at);
            const n = nodes[i + 1];
            const it = items[i + 1];
            if (n) sysTl.fromTo(n, { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.3 }, at + 0.3);
            if (it) sysTl.fromTo(it, { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, duration: 0.5 }, at + 0.32);
          });
          if (fbEdge) sysTl.fromTo(fbEdge, { drawSVG: "0%" }, { drawSVG: "100%", duration: 0.8, ease: "power1.inOut" }, 1.75);
          if (fbLabel) sysTl.fromTo(fbLabel, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 2.3);
          ScrollTrigger.create({
            trigger: diagram,
            start: "top bottom",
            end: "bottom top",
            onToggle: (self) => {
              visible = self.isActive;
              syncPackets();
            },
          });

          /* ---------------------------------------------- 3 · insight */
          const insight = one("[data-lb-insight]");
          const insTl = gsap.timeline({
            scrollTrigger: { trigger: insight ?? section, start: "top 76%", once: true },
          });
          insTl.fromTo(
            words,
            { autoAlpha: 0, y: 18, filter: "blur(12px)" },
            { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 1.3, stagger: 0.08, ease: "glide" },
            0,
          );
          const landed = 0.08 * (WORD_COUNT - 1) + 0.6;
          insTl.call(() => stageBus.pulse(0.7), [], landed);
          if (disclaimer)
            insTl.fromTo(disclaimer, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.9, ease: "power1.out" }, landed + 0.3);
        }

        return () => {
          // reverted to the static final state: make the readouts agree with it
          if (wghtVal) wghtVal.textContent = String(WGHT_TO);
          if (wghtFill) wghtFill.style.transform = `scaleX(${(WGHT_TO - WGHT_MIN) / (WGHT_MAX - WGHT_MIN)})`;
          iterEls.forEach((el) => (el.textContent = "iteration 00"));
        };
      });
    },
    { scope: root },
  );

  return (
    <section
      id="ch-lazybull"
      ref={root}
      aria-labelledby="lazybull-name"
      className="relative lg:motion-safe:h-[463vh]"
    >
      {/* where "03.2" in the chapter's contents lands: pinned, the section's own
          top is still inside the fly-through that leads here, so the anchor sits
          just past the title's arrival */}
      <span
        id="lazybull"
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-px w-px lg:motion-safe:[.js_&]:top-[34vh]"
      />
      <div className="relative lg:motion-safe:sticky lg:motion-safe:top-0 lg:motion-safe:h-screen lg:motion-safe:overflow-hidden">
        {/* --------------------------------------------- header row */}
        <div
          data-lb-head=""
          className="gutter relative z-[2] pt-24 md:pt-32 lg:motion-safe:absolute lg:motion-safe:inset-x-0 lg:motion-safe:top-0 lg:motion-safe:pt-24"
        >
          <div className="frame flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="-ml-2 flex items-center gap-x-4 bg-void/70 px-2 py-1">
              <span className="mono-label tnum text-paper">03.2</span>
              <span aria-hidden="true" className="h-px w-10 bg-line-strong md:w-16" />
              <span className="mono-label inline-flex items-center gap-2.5 text-fog">
                <span className="status-dot" aria-hidden="true" />
                {lb.eyebrow}
                {STATUS ? ` · ${STATUS}` : ""}
              </span>
            </div>
            <span
              data-lb-headname=""
              aria-hidden="true"
              className="mono-label hidden bg-void/70 px-2 py-1 text-mute lg:motion-safe:inline lg:motion-safe:opacity-0"
            >
              / {lb.name}
            </span>
          </div>
        </div>

        {/* ------------------------------------------ 1 · title */}
        <div
          data-lb-phase="title"
          className="gutter relative pt-10 md:pt-12 lg:motion-safe:absolute lg:motion-safe:inset-0 lg:motion-safe:flex lg:motion-safe:flex-col lg:motion-safe:justify-between lg:motion-safe:pb-[11vh] lg:motion-safe:pt-[9.5rem]"
        >
          <div className="frame grid grid-cols-12 gap-x-4 gap-y-8 md:gap-x-6">
            <p
              data-lb-kind=""
              className="mono-label col-span-12 -ml-[0.3em] max-w-[44ch] leading-[1.75] text-mute md:col-span-7 lg:col-span-5"
            >
              <Scrim tone="firm">{lb.kind}</Scrim>
            </p>
            <p
              data-lb-lead=""
              className="col-span-12 text-statement leading-[1.25] text-paper md:col-span-8 lg:col-span-4 lg:col-start-9"
            >
              {LEAD.map((part, i) => (
                <span key={i} className="-ml-[0.3em] block">
                  <Scrim flush>{part}</Scrim>
                </span>
              ))}
            </p>
          </div>
          <div className="frame relative mt-14 md:mt-20 lg:motion-safe:mt-0">
          <h3
            id="lazybull-name"
            className="text-hero font-light [contain:layout_style] motion-reduce:font-bold"
          >
            <span className="sr-only">{lb.name}</span>
            <span aria-hidden="true" data-lb-name="" className="block">
              {NAME_LINES.map((lineWords, li) => (
                <span
                  key={li}
                  data-lb-line=""
                  className="-mb-[0.14em] -mt-[0.04em] block overflow-clip pb-[0.14em] pt-[0.04em] tracking-[-0.055em]"
                >
                  {lineWords.map((w, wi) => (
                    <Fragment key={wi}>
                      {wi > 0 && " "}
                      <span className="inline-block whitespace-nowrap">
                        {Array.from(w).map((c, ci) => (
                          <span key={ci} data-lb-char="" className="inline-block">
                            {c}
                          </span>
                        ))}
                      </span>
                    </Fragment>
                  ))}
                </span>
              ))}
            </span>
          </h3>
          {/* the variable-font axis this scene is scrubbing (on a void plate:
              wherever the paths are already drawn behind it, e.g. reduced motion) */}
          <div
            aria-hidden="true"
            className="-ml-2 mt-7 flex w-fit items-center gap-3 bg-void/70 px-2 py-1.5 lg:absolute lg:-right-2 lg:top-[calc(0.7em-0.375rem)] lg:ml-0 lg:mt-0 lg:text-hero"
          >
            <span className="mono-label text-dim">wght</span>
            <span className="relative block h-px w-24 bg-line-strong md:w-32">
              <span
                data-lb-wght-fill=""
                className="absolute inset-0 origin-left bg-violet"
                style={{ transform: `scaleX(${(WGHT_TO - WGHT_MIN) / (WGHT_MAX - WGHT_MIN)})` }}
              />
            </span>
            <span className="mono-label tnum text-paper">
              <span data-lb-wght-val="">{WGHT_TO}</span>
              <span className="text-dim">
                {" "}
                / {WGHT_MIN}–{WGHT_MAX}
              </span>
            </span>
          </div>
          </div>
        </div>

        {/* ------------------------------------------ 2 · system */}
        <div
          data-lb-phase="system"
          className="gutter relative pt-24 md:pt-32 lg:px-0 lg:motion-safe:absolute lg:motion-safe:inset-0 lg:motion-safe:flex lg:motion-safe:flex-col lg:motion-safe:justify-center lg:motion-safe:pb-14 lg:motion-safe:pt-28 lg:motion-safe:opacity-0"
        >
          <div className="frame grid grid-cols-12 gap-x-4 gap-y-14 md:gap-x-6 lg:block lg:max-w-none">
          <figure className="relative col-span-12 md:col-span-6">
            <div
              data-lb-band=""
              aria-hidden="true"
              className="absolute inset-0 hidden border-y border-line-strong bg-void/75 lg:block"
            />
            <div className="relative lg:gutter lg:py-9">
              <div data-lb-figure="" className="lg:frame">
                <SystemDiagram />
                <figcaption
                  data-lb-caption=""
                  className="mono-label -ml-[0.3em] mt-10 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 leading-[1.75] text-mute lg:mt-4"
                >
                  <span>
                    <Scrim tone="firm">
                      <span className="text-paper">Fig. 3.3</span> · {lb.name}, as a system. {lb.system[5].label}{" "}
                      feeds back into {lb.system[1].label.toLowerCase()}.
                    </Scrim>
                  </span>
                  <span aria-hidden="true" className="tnum text-violet-hi motion-reduce:hidden">
                    <Scrim tone="firm">
                      <span data-lb-iter="">iteration 00</span>
                    </Scrim>
                  </span>
                </figcaption>
              </div>
            </div>
          </figure>

          <div className="relative col-span-12 md:col-span-6 lg:gutter lg:pb-10 lg:pt-11">
            {/* one tone step lighter than the band: keeps the copy legible over the film */}
            <div
              data-lb-strip=""
              aria-hidden="true"
              className="absolute inset-0 hidden origin-top border-b border-line bg-void/65 lg:block"
            />
            <div className="relative space-y-12 lg:frame lg:grid lg:grid-cols-12 lg:gap-x-6 lg:space-y-0">
              <div data-lb-body="" className="space-y-5 lg:col-span-6 xl:col-span-5">
                <p className="-ml-[0.3em] max-w-[46ch] text-lead text-fog">
                  <Scrim>{lb.body[0]}</Scrim>
                </p>
                <p className="-ml-[0.3em] text-statement leading-[1.25] text-paper">
                  <Scrim flush>{lb.body[1]}</Scrim>
                </p>
              </div>
              <div data-lb-eq="" className="lg:col-span-5 lg:col-start-8 lg:self-end">
                <Equation
                  name={lb.equation}
                  as="div"
                  className="text-[clamp(1.4rem,2.4vw,2.5rem)] leading-none text-paper"
                />
                <p className="mono-label -ml-[0.3em] mt-5 max-w-[42ch] leading-[1.75] text-mute">
                  <Scrim tone="firm">Geometric Brownian motion · the model behind the synthetic paths</Scrim>
                </p>
              </div>
            </div>
          </div>
          </div>
        </div>

        {/* ------------------------------------------ 3 · insight */}
        <div
          data-lb-phase="insight"
          className="gutter relative flex min-h-[75svh] flex-col justify-center py-24 lg:motion-safe:absolute lg:motion-safe:inset-0 lg:motion-safe:min-h-0 lg:motion-safe:py-0 lg:motion-safe:opacity-0"
        >
          <div className="frame">
            <p data-lb-insight="" className="text-display font-medium">
              {INSIGHT_WORDS.map((sentence, si) => (
                <span key={si} className="block text-balance-safe">
                  {sentence.map(({ w, accent }, wi) => (
                    <Fragment key={wi}>
                      {wi > 0 && " "}
                      <span data-lb-word="" className={`inline-block ${accent ? "text-violet-hi" : ""}`}>
                        {w}
                      </span>
                    </Fragment>
                  ))}
                </span>
              ))}
            </p>
            {/* the honesty line: one OPAQUE plate behind the whole block (not
                line masks, not a tint), so its contrast is the token's own
                (mute on void) whatever the film does behind it: the plume
                runs straight through here on phones, and a pulse can take
                any tint to white. Pinned, it is the frame's footnote, in the
                calm band under the distribution and clear of the letterbox
                (the matte closes 8.5vh over this frame; this sits 5vh above). */}
            <p
              data-lb-disclaimer=""
              className="mono-label -ml-3 mt-10 w-fit max-w-[calc(52ch+1.5rem)] bg-void px-3 py-1.5 leading-[1.9] text-mute md:mt-12 lg:motion-safe:absolute lg:motion-safe:bottom-[13.5vh]"
            >
              {lb.disclaimer}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

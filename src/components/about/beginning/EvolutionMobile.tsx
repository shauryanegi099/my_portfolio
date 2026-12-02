"use client";

/**
 * Chapter 01 · "The Evolution" for phones and tablets (<1024px).
 *
 * No pin. Four stacked frames, one simplified device state per stage, each
 * with its own short entrance when it scrolls in. A vertical rail on the left
 * carries the timeline: the violet fill follows the reading line (50% of the
 * viewport), a sticky playhead rides that line showing the current t, and
 * each stage's dot lights as the playhead passes it.
 *
 * Static markup = final states (reduced motion / no JS): every frame is
 * complete, the rail is fully drawn, the playhead is hidden.
 */
import { useRef, type CSSProperties, type ReactNode } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { beginning } from "@/content/story";
import { stageBus } from "@/components/about/stage/stageBus";
import { BFS_LINES } from "./code";
import {
  applyCrt,
  applyEditor,
  applyTerminal,
  applyWireframe,
  crtEls,
  crtSchedule,
  editorEls,
  termEls,
  wireframeEls,
} from "./drive";
import { C, clamp01, makeWriter, splitMarker, u } from "./kit";
import {
  BrowserPane,
  ChartPane,
  CrtChin,
  CrtLayer,
  EditorPane,
  Marker,
  REPLAY_S,
  RESAMPLE_EVENT,
  SessionTranscript,
  TerminalPane,
} from "./parts";
import { makeChartState, type ChartState } from "./synth";

/** How far the particle film recedes while the frames are on screen. */
const DIM = 0.35;
const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

const BEVEL = "inset 0 1px 0 rgba(236,235,230,0.075), inset 0 0 0 1px rgba(236,235,230,0.045)";

/**
 * A device body `h` device units tall (it is --k units wide: 420 on phones,
 * 500 on tablets, so tablets get more room rather than bigger type).
 * `crt` = the thick 4:3 body: a sunken, tone-stepped bevel (lit bottom wall,
 * dark top wall), curved glass and a chin with vents, power key and LED.
 */
function Device({ h, crt = false, children }: { h: number; crt?: boolean; children: ReactNode }) {
  const recess: CSSProperties = crt
    ? {
        top: u(20),
        left: u(20),
        right: u(20),
        bottom: u(46),
        borderRadius: u(18),
        borderStyle: "solid",
        borderWidth: u(6),
        borderColor: `${C.bevelTop} ${C.bevelSide} ${C.bevelBottom}`,
        background: C.recessCrt,
      }
    : { inset: u(6), borderRadius: u(7), border: `1px solid ${C.recessNow}`, background: C.recessNow };
  const glass: CSSProperties = crt
    ? { inset: u(2), borderRadius: `${u(13)} / ${u(17)}`, background: C.glassCrt }
    : { inset: 0, borderRadius: u(4), background: C.void };
  return (
    <div
      className="@container relative w-full [--k:420] [--u:calc(100cqw/var(--k))] md:[--k:500]"
      style={{ aspectRatio: `var(--k) / ${h}` }}
    >
      <div
        className="absolute inset-0"
        style={{ borderRadius: crt ? u(26) : u(11), background: crt ? C.shellCrt : C.shellNow, boxShadow: BEVEL }}
      >
        {crt && <CrtChin scale={46 / 64} />}
        <div className="absolute" style={recess}>
          <div className="absolute overflow-hidden" style={glass}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function Workspace({ children }: { children: ReactNode }) {
  return (
    <div className="absolute" style={{ inset: u(5) }}>
      {children}
    </div>
  );
}

export default function EvolutionMobile() {
  const root = useRef<HTMLDivElement>(null);
  const chart = useRef<ChartState>(makeChartState());
  const stages = beginning.stages;
  const lines = beginning.firstSession;

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const q = (n: string, scope: ParentNode = el) => scope.querySelector<HTMLElement>(`[data-evo="${n}"]`);
      const qa = (n: string, scope: ParentNode = el) => Array.from(scope.querySelectorAll<HTMLElement>(`[data-evo="${n}"]`));

      // the t₂ browser pane reports its own live width
      const br = q("br");
      const brW = q("br-w");
      let ro: ResizeObserver | null = null;
      if (br && brW) {
        ro = new ResizeObserver((entries) => {
          const w = entries[0]?.contentRect.width ?? 0;
          if (w > 0) brW.textContent = `${Math.round(w)} px`;
        });
        ro.observe(br);
      }

      const mm = gsap.matchMedia();
      mm.add("(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)", (_ctx, contextSafe) => {
        const safe = <F extends (...args: never[]) => unknown>(f: F): F => (contextSafe ? (contextSafe(f) as F) : f);
        const W = makeWriter();
        const list = q("m-list");
        const fill = q("m-fill");
        const headSub = q("m-head-sub");
        const head = q("m-head-mark");
        const items = qa("m-stage");
        const dots = qa("m-dot");
        const frames = qa("m-frame");

        /* ---------- the film recedes while the frames are on stage ---------- */
        ScrollTrigger.create({
          trigger: list,
          start: "top 85%",
          end: "bottom 15%",
          onUpdate: (self) => {
            const p = self.progress;
            stageBus.dim = 1 - DIM * Math.min(smooth(p / 0.05), smooth((1 - p) / 0.05));
          },
          onLeave: () => {
            stageBus.dim = 1;
          },
          onLeaveBack: () => {
            stageBus.dim = 1;
          },
        });

        /* ---------- rail ---------- */
        gsap.fromTo(
          fill,
          { scaleY: 0 },
          { scaleY: 1, ease: "none", scrollTrigger: { trigger: list, start: "top 50%", end: "bottom 50%", scrub: 0.4 } },
        );
        let active = -2;
        const setActive = safe((k: number) => {
          if (k === active) return;
          active = k;
          dots.forEach((d, i) => (d.dataset.state = i < k ? "past" : i === k ? "active" : "future"));
          if (head) head.dataset.state = k < 0 ? "idle" : "active";
          if (headSub) {
            headSub.textContent = splitMarker(stages[Math.max(0, k)].marker).sub;
            gsap.fromTo(headSub, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "glide", overwrite: true });
          }
        });
        setActive(-1);
        items.forEach((li, i) =>
          ScrollTrigger.create({
            trigger: li,
            start: "top 50%",
            onEnter: () => setActive(i),
            onLeaveBack: () => setActive(i - 1),
          }),
        );

        /* ---------- entrances ---------- */
        const builders: ((frame: HTMLElement) => gsap.core.Timeline)[] = [
          // t₀: the CRT powers on and types the first session
          (frame) => {
            const crt = q("crt", frame);
            const line = q("crt-line", frame);
            const els = crtEls(frame, lines);
            const st: Record<string, number> = {};
            lines.forEach((_, i) => (st[`c${i}`] = 0));
            const sync = () => applyCrt(W, els, (i) => st[`c${i}`]);
            gsap.set(crt, { scaleX: 0, scaleY: 0.008 });
            gsap.set(line, { opacity: 0, scaleX: 0 });
            sync();
            const tl = gsap.timeline({ paused: true, onUpdate: sync });
            tl.set(line, { opacity: 1 }, 0.1)
              .to(line, { scaleX: 1, duration: 0.28, ease: "power2.out" }, 0.1)
              .set(crt, { scaleX: 1 }, 0.38)
              .to(crt, { scaleY: 1, duration: 0.42, ease: "power3.out" }, 0.38)
              .to(line, { opacity: 0, duration: 0.2 }, 0.5);
            crtSchedule(lines, 0.95, 0.055).steps.forEach(({ i, at, d, len }) =>
              tl.to(st, { [`c${i}`]: len, duration: d, ease: "none" }, at),
            );
            return tl;
          },
          // t₁: the function gets written, the test passes
          (frame) => {
            const els = editorEls(frame);
            const st = { code: 0, test: 0 };
            const sync = () => applyEditor(W, els, st.code, st.test);
            sync();
            const tl = gsap.timeline({ paused: true, onUpdate: sync });
            tl.to(st, { code: BFS_LINES.length, duration: 2.1, ease: "none" }, 0.2)
              .to(st, { test: 1, duration: 0.1 }, 2.45)
              .to(st, { test: 2, duration: 0.1 }, 2.7);
            return tl;
          },
          // t₂: editor + browser slide together, the site assembles
          (frame) => {
            const ed = q("ed", frame);
            const brPane = q("br", frame);
            const wf = wireframeEls(frame);
            const st = { wf: 0 };
            const sync = () => applyWireframe(W, wf, st.wf);
            gsap.set(ed, { xPercent: -8, opacity: 0 });
            gsap.set(brPane, { xPercent: 8, opacity: 0 });
            sync();
            const tl = gsap.timeline({ paused: true, onUpdate: sync });
            tl.to(ed, { xPercent: 0, opacity: 1, duration: 0.9, ease: "glide" }, 0)
              .to(brPane, { xPercent: 0, opacity: 1, duration: 0.9, ease: "glide" }, 0.12)
              .to(st, { wf: wf.length, duration: 1.3, ease: "none" }, 0.55);
            return tl;
          },
          // t₃: chart + terminal rise, the (synthetic) simulation runs
          (frame) => {
            const chEl = q("ch", frame);
            const tmEl = q("tm", frame);
            const tmE = termEls(frame);
            const cs = chart.current;
            const st = { cmd: 0, started: 0, sim: 0, done: 0, reveal: 0 };
            const sync = () => {
              applyTerminal(W, tmE, st);
              cs.reveal = st.reveal;
              cs.sim = st.sim;
            };
            gsap.set([chEl, tmEl], { opacity: 0, y: 16 });
            sync();
            const tl = gsap.timeline({ paused: true, onUpdate: sync });
            tl.to(chEl, { opacity: 1, y: 0, duration: 0.9, ease: "glide" }, 0)
              .to(tmEl, { opacity: 1, y: 0, duration: 0.9, ease: "glide" }, 0.15)
              .to(st, { reveal: 1, duration: 0.9, ease: "power1.inOut" }, 0.3)
              .to(st, { cmd: 1, duration: 0.5, ease: "none" }, 0.65)
              .set(st, { started: 1 }, 1.25)
              .to(st, { sim: 1, duration: 1.4, ease: "power1.inOut" }, 1.3)
              .set(st, { done: 1 }, 2.75);
            return tl;
          },
        ];

        const entrances = frames.map((frame, i) => {
          const build = builders[i];
          if (!build) return null;
          const tl = build(frame);
          ScrollTrigger.create({ trigger: frame, start: "top 80%", once: true, onEnter: () => tl.play() });
          return tl;
        });

        // clicking the chart re-runs the simulation: the terminal follows it
        const station = frames[3];
        const stationTm = station ? termEls(station) : null;
        const run = { cmd: 1, started: 1, sim: 0, done: 0 };
        const onResample = safe(() => {
          if (!stationTm) return;
          entrances[3]?.progress(1);
          run.sim = 0;
          run.done = 0;
          gsap.to(run, {
            sim: 1,
            duration: REPLAY_S,
            ease: "power1.inOut",
            overwrite: true,
            onUpdate: () => applyTerminal(W, stationTm, run),
            onComplete: () => applyTerminal(W, stationTm, { ...run, done: 1 }),
          });
        });
        station?.addEventListener(RESAMPLE_EVENT, onResample);
        // the chart is a button: focused (keyboard / switch access) before its
        // entrance has run, it would be lit half-faded. Land the frame at once.
        const onStationFocus = () => entrances[3]?.progress(1);
        station?.addEventListener("focusin", onStationFocus);

        return () => {
          station?.removeEventListener("focusin", onStationFocus);
          station?.removeEventListener(RESAMPLE_EVENT, onResample);
          stageBus.dim = 1;
          W.reset();
          dots.forEach((d) => delete d.dataset.state);
          if (head) delete head.dataset.state;
          if (headSub) headSub.textContent = splitMarker(stages[0].marker).sub;
          const cs = chart.current;
          cs.reveal = 1;
          cs.sim = 1;
        };
      });

      return () => {
        ro?.disconnect();
        mm.revert();
      };
    },
    { scope: root },
  );

  const frames: ReactNode[] = [
    <Device key="t0" h={330} crt>
      <CrtLayer lines={lines} size={20} pad={[22, 24]} />
      <span
        data-evo="crt-line"
        aria-hidden="true"
        className="absolute inset-x-0 top-1/2"
        style={{ height: 2, marginTop: -1, background: C.signal, opacity: 0 }}
      />
    </Device>,
    <Device key="t1" h={444}>
      <Workspace>
        <EditorPane style={{ inset: 0 }} />
      </Workspace>
    </Device>,
    <Device key="t2" h={300}>
      <Workspace>
        <EditorPane compact style={{ left: 0, top: 0, width: "39.4%", height: "100%" }} />
        <BrowserPane style={{ left: "40.6%", top: 0, width: "59.4%", height: "100%" }} />
      </Workspace>
    </Device>,
    <Device key="t3" h={372}>
      <Workspace>
        <ChartPane chartRef={chart} style={{ left: 0, top: 0, width: "100%", height: "57%" }} />
        <TerminalPane style={{ left: 0, top: "58.4%", width: "100%", height: "41.6%" }} />
      </Workspace>
    </Device>,
  ];

  return (
    <div ref={root} className="gutter relative pb-28 pt-4 md:pb-40 lg:hidden">
      <div className="frame">
        <p className="mono-label mb-12 text-dim">
          <span className="text-mute">Fig. 1.1</span> · From one terminal to a working system
        </p>
        <div className="relative grid grid-cols-[var(--rail-w)_minmax(0,1fr)] gap-x-[var(--rail-gap)] [--rail-gap:14px] [--rail-w:24px] md:[--rail-gap:32px] md:[--rail-w:28px]">
          {/* the rail */}
          <div aria-hidden="true" className="relative">
            <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line-strong" />
            <span data-evo="m-fill" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 origin-top bg-violet" />
            {/* the playhead: above the stage dots it rides over; only shown
                while it is actually on the reading line (a stage is active) */}
            <div className="sticky top-[calc(50svh-12px)] z-10 flex justify-center motion-reduce:hidden">
              <span
                data-evo="m-head-mark"
                className="flex h-6 scale-75 items-center justify-center rounded-full border border-violet bg-ink px-2 font-mono text-[11px] leading-none text-violet-hi opacity-0 transition-[opacity,scale] duration-500 ease-out data-[state=active]:scale-100 data-[state=active]:opacity-100"
              >
                t
                <span data-evo="m-head-sub" className="relative top-[0.32em] text-[0.8em]">
                  {splitMarker(stages[0].marker).sub}
                </span>
              </span>
            </div>
          </div>

          {/* the stages */}
          <ol data-evo="m-list" className="flex flex-col gap-24 md:gap-32">
            {stages.map((s, i) => (
              <li key={s.key} data-evo="m-stage" className="relative">
                <span
                  data-evo="m-dot"
                  aria-hidden="true"
                  className="absolute top-[3px] size-[9px] -translate-x-1/2 rounded-full border border-violet bg-violet transition-colors duration-500 data-[state=future]:border-line-strong data-[state=future]:bg-ink data-[state=past]:bg-ink"
                  style={{ left: "calc(-1 * (var(--rail-gap) + var(--rail-w) / 2))" }}
                />
                <div className="[text-shadow:0_0_14px_#050506,0_0_3px_#050506]">
                  <p className="mono-label flex items-baseline gap-2 text-mute">
                    <Marker marker={s.marker} className="text-violet-hi" />
                    <span aria-hidden="true">·</span>
                    <span>{s.label}</span>
                  </p>
                  <h3 className="mt-4 text-title font-medium text-paper text-balance-safe">{s.title}</h3>
                  <p className="mt-4 max-w-[34ch] text-lead text-fog">{s.caption}</p>
                  {i === 0 && <SessionTranscript lines={lines} />}
                </div>
                <div data-evo="m-frame" className="mt-10 max-w-[34rem] md:max-w-[38rem]">
                  {frames[i]}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

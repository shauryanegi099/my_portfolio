"use client";

/**
 * Presentational pieces of the Chapter 01 "device": the CRT phosphor layer,
 * editor, browser, chart and terminal panes. Pure markup authored in their
 * FINAL state (what reduced-motion and no-JS visitors see). Motion code finds
 * the moving parts through `data-evo` hooks and drives them imperatively.
 *
 * Everything inside a device is sized in device units (`u()`), see kit.ts.
 */
import { useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import Canvas2D from "@/components/ui/Canvas2D";
import { C, splitMarker, u } from "./kit";
import {
  BFS_FILE,
  BFS_LINES,
  BFS_TEST_FILE,
  BFS_TOKENS,
  CODE_LH,
  CODE_SIZE,
  SIM_CMD,
  SIM_DONE,
  SIM_NOTE,
  SIM_PATHS,
  TEST_CMD,
  TEST_RESULT,
  TOK_COLOR,
} from "./code";
import { drawChart, makeFan, NOW_X, REPLAY_S, type ChartState } from "./synth";

/** Bubbling DOM event fired when the chart is resampled. */
export const RESAMPLE_EVENT = "evo:resample";
export { REPLAY_S };

/* ------------------------------------------------------------------ */
/* small atoms                                                         */
/* ------------------------------------------------------------------ */

/**
 * "t₀" typeset as t + a real subscript (fonts may lack U+2080 glyphs).
 * Always lower-case, even inside upper-case mono labels: t is time.
 */
export function Marker({ marker, className = "" }: { marker: string; className?: string }) {
  const { base, sub } = splitMarker(marker);
  return (
    <span className={`normal-case ${className}`}>
      {base}
      <sub className="relative -bottom-[0.14em] align-baseline text-[0.74em]">{sub}</sub>
    </span>
  );
}

/**
 * The t₀ session as text for assistive tech. The CRT is a picture of a screen
 * (aria-hidden, like every pane's chrome), but what it says is part of the
 * story, so it is read out with the t₀ stage. Lines starting with ">" are
 * typed; the others are the machine answering.
 */
export function SessionTranscript({ lines }: { lines: readonly string[] }) {
  const said = lines.map((line) => {
    const typed = line.startsWith(">");
    const text = typed ? line.replace(/^>\s*/, "") : line;
    return `${typed ? "Typed" : "Answer"}: ${text}${/[.!?]$/.test(text) ? "" : "."}`;
  });
  return <p className="sr-only">{said.join(" ")}</p>;
}

export function Check({ size = 10 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      style={{ width: u(size), height: u(size), flex: "none" }}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="square"
    >
      <path d="M2.2 6.4 4.9 9 9.9 3.2" />
    </svg>
  );
}

const mono = (size: number, lh: number, extra: CSSProperties = {}): CSSProperties => ({
  fontSize: u(size),
  lineHeight: u(lh),
  ...extra,
});

/** Generic pane: hairline frame + a title bar. `evo` is the motion hook. */
export function Pane({
  evo,
  title,
  meta,
  children,
  style,
  barHeight = 24,
  decorative = false,
}: {
  evo?: string;
  title: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
  barHeight?: number;
  /** hide the whole pane from assistive tech (pure illustration) */
  decorative?: boolean;
}) {
  return (
    <div
      data-evo={evo}
      aria-hidden={decorative || undefined}
      className="absolute overflow-hidden"
      style={{
        background: C.ink,
        border: `1px solid ${C.paneEdge}`,
        borderRadius: u(3),
        ...style,
      }}
    >
      <div
        aria-hidden="true"
        className="flex items-center justify-between font-mono"
        style={{
          height: u(barHeight),
          padding: `0 ${u(10)}`,
          background: C.panel,
          borderBottom: `1px solid ${C.paneRule}`,
          gap: u(10),
          ...mono(9.5, barHeight, { letterSpacing: "0.06em" }),
        }}
      >
        <span className="min-w-0 truncate uppercase" style={{ color: C.mute }}>
          {title}
        </span>
        {meta}
      </div>
      <div className="relative" style={{ height: `calc(100% - ${u(barHeight)})` }}>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* t₀: CRT phosphor layer                                              */
/* ------------------------------------------------------------------ */

/**
 * The phosphor text + scanlines + glass. Lines starting with ">" are typed
 * input (they get a caret slot); the others are the machine answering.
 * Hooks: crt-text-{i}, crt-caret-{i}. Carets are shown/hidden with
 * `visibility` (their blink animates opacity).
 */
export function CrtLayer({
  lines,
  size = 25,
  pad = [34, 38],
  evo = "crt",
  style,
}: {
  lines: readonly string[];
  size?: number;
  pad?: [number, number];
  evo?: string;
  style?: CSSProperties;
}) {
  const lastInput = lines.reduce((acc, l, i) => (l.startsWith(">") ? i : acc), -1);
  const lh = size * 1.55;
  return (
    <div data-evo={evo} aria-hidden="true" className="absolute inset-0" style={{ background: C.glassCrt, ...style }}>
      <div
        className="absolute font-mono"
        style={{
          left: u(pad[1]),
          right: u(pad[1]),
          top: u(pad[0]),
          color: C.phosphor,
          textShadow: `0 0 ${u(7)} rgba(95,211,148,0.34)`,
          ...mono(size, lh, { letterSpacing: "0.01em" }),
        }}
      >
        {lines.map((line, i) => (
          <div key={i} className="whitespace-pre" style={{ minHeight: u(lh) }}>
            <span data-evo={`crt-text-${i}`}>{line}</span>
            {line.startsWith(">") && (
              <span
                data-evo={`crt-caret-${i}`}
                className="caret"
                style={{ visibility: i === lastInput ? "visible" : "hidden", marginLeft: "0.08em" }}
              />
            )}
          </div>
        ))}
      </div>
      {/* scanlines (device-pixel pitch, very low contrast) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "repeating-linear-gradient(180deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.34) 2px, rgba(0,0,0,0.34) 3px)",
        }}
      />
      {/* phosphor wash + curved-glass falloff toward the edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: "rgba(95,211,148,0.024)",
          borderRadius: "inherit",
          boxShadow: `inset 0 0 ${u(80)} rgba(0,0,0,0.9)`,
        }}
      />
      {/* one soft reflection on the glass */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: "linear-gradient(162deg, rgba(236,235,230,0.055) 0%, rgba(236,235,230,0) 32%)" }}
      />
    </div>
  );
}

/** The CRT's chin: engraved vent grooves, a power key and the (live) LED. */
export function CrtChin({ evo, scale = 1, style }: { evo?: string; scale?: number; style?: CSSProperties }) {
  const s = (n: number) => u(n * scale);
  return (
    <span data-evo={evo} aria-hidden="true" className="absolute inset-x-0 bottom-0 block" style={{ height: s(64), ...style }}>
      <span className="absolute flex flex-col" style={{ left: s(56), top: "50%", gap: s(5), transform: "translateY(-50%)" }}>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="block"
            style={{ width: s(64), height: 1, background: "rgba(0,0,0,0.62)", boxShadow: "0 1px 0 rgba(236,235,230,0.055)" }}
          />
        ))}
      </span>
      <span
        className="absolute"
        style={{
          right: s(78),
          top: "50%",
          width: s(30),
          height: s(11),
          marginTop: s(-5.5),
          borderRadius: s(3),
          background: "#141418",
          boxShadow: "inset 0 1px 0 rgba(236,235,230,0.07), 0 0 0 1px rgba(0,0,0,0.45)",
        }}
      />
      <span
        data-evo={evo ? `${evo}-led` : undefined}
        className="absolute rounded-full"
        style={{ right: s(56), top: "50%", width: s(6), height: s(6), marginTop: s(-3), background: C.signal }}
      />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* t₁: editor                                                          */
/* ------------------------------------------------------------------ */

const TEST_H = 62;
const STATUS_H = 20;

/**
 * Hooks: ed-ln (line numbers), ed-cl (code lines), ed-hl (active line),
 * ed-caret, ed-t1/ed-t2 (test panel lines), ed-pos (live "Ln, Col").
 */
export function EditorPane({ evo = "ed", style, compact = false }: { evo?: string; style?: CSSProperties; compact?: boolean }) {
  const last = BFS_LINES.length - 1;
  return (
    <div
      data-evo={evo}
      aria-hidden="true"
      className="absolute overflow-hidden"
      style={{ background: C.ink, border: `1px solid ${C.paneEdge}`, borderRadius: u(3), ...style }}
    >
      {/* tab strip */}
      <div
        className="flex items-stretch font-mono"
        style={{ height: u(26), background: C.panel, borderBottom: `1px solid ${C.paneRule}`, ...mono(10, 26) }}
      >
        <span
          className="relative flex items-center"
          style={{ padding: `0 ${u(12)}`, background: C.ink, color: C.paper, borderRight: `1px solid ${C.paneRule}` }}
        >
          <span className="absolute inset-x-0 top-0" style={{ height: 1, background: C.violet }} />
          {BFS_FILE}
        </span>
        {!compact && (
          <span className="flex items-center" style={{ padding: `0 ${u(12)}`, color: C.dim }}>
            {BFS_TEST_FILE}
          </span>
        )}
      </div>

      {/* code */}
      <div className="relative flex font-mono" style={{ paddingTop: u(12), ...mono(CODE_SIZE, CODE_LH) }}>
        <div className="flex-none text-right tnum" style={{ width: u(36), paddingRight: u(12), color: C.dim }}>
          {BFS_LINES.map((_, i) => (
            <div key={i} data-evo="ed-ln" style={{ height: u(CODE_LH) }}>
              {i + 1}
            </div>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div
            data-evo="ed-hl"
            className="absolute inset-x-0 top-0"
            style={{
              height: u(CODE_LH),
              background: "rgba(236,235,230,0.035)",
              transform: `translateY(${u(CODE_LH * last)})`,
            }}
          />
          {BFS_TOKENS.map((toks, i) => (
            <div key={i} data-evo="ed-cl" className="relative whitespace-pre" style={{ height: u(CODE_LH) }}>
              {toks.map((tk, j) => (
                <span key={j} style={{ color: TOK_COLOR[tk.k] }}>
                  {tk.t}
                </span>
              ))}
            </div>
          ))}
          <span
            data-evo="ed-caret"
            className="caret absolute left-0 top-0"
            style={{
              width: u(1.6),
              height: u(CODE_SIZE * 1.25),
              marginTop: u((CODE_LH - CODE_SIZE * 1.25) / 2),
              background: C.violetHi,
              transform: `translate(${BFS_LINES[last].length}ch, ${u(CODE_LH * last)})`,
            }}
          />
        </div>
      </div>

      {/* test panel */}
      <div
        className="absolute inset-x-0 font-mono"
        style={{
          bottom: u(STATUS_H),
          height: u(TEST_H),
          borderTop: `1px solid ${C.paneRule}`,
          padding: `${u(8)} ${u(12)}`,
          background: C.ink,
          ...mono(10.5, 16.5),
        }}
      >
        <div className="uppercase" style={{ color: C.dim, fontSize: u(8.5), letterSpacing: "0.1em" }}>
          tests
        </div>
        <div data-evo="ed-t1" className="truncate whitespace-pre" style={{ color: C.fog }}>
          <span style={{ color: C.dim }}>$ </span>
          {TEST_CMD}
        </div>
        <div data-evo="ed-t2" className="flex items-center" style={{ color: C.signal, gap: u(6) }}>
          <Check />
          {TEST_RESULT}
        </div>
      </div>

      {/* status bar: the caret position is live */}
      <div
        className="absolute inset-x-0 bottom-0 flex items-center justify-between font-mono"
        style={{
          height: u(STATUS_H),
          padding: `0 ${u(12)}`,
          background: C.panel,
          borderTop: `1px solid ${C.paneRule}`,
          color: C.dim,
          ...mono(9, STATUS_H, { letterSpacing: "0.04em" }),
        }}
      >
        <span data-evo="ed-pos" className="tnum whitespace-nowrap">
          {`Ln ${BFS_LINES.length}, Col ${BFS_LINES[last].length + 1}`}
        </span>
        <span className="truncate whitespace-nowrap uppercase" style={{ paddingLeft: u(10) }}>
          {compact ? "py" : "utf-8 · python"}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* t₂: browser with a website wireframe                                */
/* ------------------------------------------------------------------ */

const bar = (w: string, h: number, a: number, extra: CSSProperties = {}): CSSProperties => ({
  display: "block",
  width: w,
  height: u(h),
  background: `rgba(236,235,230,${a})`,
  ...extra,
});

function Chevron({ dir }: { dir: "l" | "r" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 8 8" style={{ width: u(8), height: u(8), flex: "none" }} fill="none" stroke="currentColor" strokeWidth="1.2">
      <path d={dir === "l" ? "M5 1.5 2.5 4 5 6.5" : "M3 1.5 5.5 4 3 6.5"} />
    </svg>
  );
}

function ImageBox({ style, evo }: { style?: CSSProperties; evo?: string }) {
  return (
    <div data-evo={evo} className="relative" style={{ background: C.raise, border: `1px solid ${C.line}`, ...style }}>
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
        <path d="M0 0 100 100M100 0 0 100" stroke="rgba(236,235,230,0.09)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** Hooks: br-w (live pane width readout), wf (wireframe blocks, in build order). */
export function BrowserPane({ evo = "br", style, widthLabel = "" }: { evo?: string; style?: CSSProperties; widthLabel?: string }) {
  return (
    <div
      data-evo={evo}
      aria-hidden="true"
      className="absolute overflow-hidden"
      style={{ background: C.ink, border: `1px solid ${C.paneEdge}`, borderRadius: u(3), ...style }}
    >
      <div
        className="flex items-center font-mono"
        style={{
          height: u(26),
          gap: u(7),
          padding: `0 ${u(9)}`,
          background: C.panel,
          borderBottom: `1px solid ${C.paneRule}`,
          color: C.dim,
          ...mono(9.5, 26),
        }}
      >
        <Chevron dir="l" />
        <Chevron dir="r" />
        <span
          className="flex min-w-0 flex-1 items-center justify-between rounded-full"
          style={{
            height: u(16),
            padding: `0 ${u(9)}`,
            background: C.ink,
            border: `1px solid ${C.paneRule}`,
            color: C.mute,
            gap: u(8),
            lineHeight: u(16),
          }}
        >
          <span className="truncate">localhost:3000</span>
          <span data-evo="br-w" className="tnum whitespace-nowrap" style={{ color: C.dim }}>
            {widthLabel}
          </span>
        </span>
      </div>

      <div className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ top: u(26), padding: `${u(14)} ${u(16)}` }}>
        {/* nav */}
        <div data-evo="wf" className="flex items-center" style={{ height: u(16), gap: u(10) }}>
          <span style={bar(u(12), 12, 0.24)} />
          <span style={bar(u(34), 4, 0.18)} />
          <span className="flex-1" />
          <span style={bar(u(22), 3, 0.14)} />
          <span style={bar(u(28), 3, 0.14)} />
          <span style={bar(u(20), 3, 0.14)} />
          <span className="rounded-full" style={{ width: u(38), height: u(13), border: `1px solid ${C.lineStrong}`, flex: "none" }} />
        </div>
        {/* hero */}
        <div className="grid" style={{ gridTemplateColumns: "1.2fr 1fr", gap: u(18), marginTop: u(30) }}>
          <div>
            <span data-evo="wf" style={bar("94%", 13, 0.32)} />
            <span data-evo="wf" style={bar("72%", 13, 0.32, { marginTop: u(8) })} />
            <span data-evo="wf" style={{ display: "block", marginTop: u(16) }}>
              <span style={bar("90%", 4, 0.13)} />
              <span style={bar("76%", 4, 0.13, { marginTop: u(7) })} />
              <span style={bar("58%", 4, 0.13, { marginTop: u(7) })} />
            </span>
            <span data-evo="wf" className="flex items-center" style={{ marginTop: u(18), gap: u(8) }}>
              <span className="rounded-full" style={{ width: u(58), height: u(17), background: C.violet, flex: "none" }} />
              <span className="rounded-full" style={{ width: u(46), height: u(17), border: `1px solid ${C.lineStrong}`, flex: "none" }} />
            </span>
          </div>
          <ImageBox evo="wf" style={{ minHeight: u(132) }} />
        </div>
        {/* proof strip */}
        <div data-evo="wf" className="flex items-center justify-between" style={{ marginTop: u(30), gap: u(12) }}>
          {[0.13, 0.1, 0.13, 0.1, 0.13].map((a, i) => (
            <span key={i} style={bar("14%", 5, a)} />
          ))}
        </div>
        {/* features */}
        <div className="grid grid-cols-3" style={{ gap: u(12), marginTop: u(28) }}>
          {[0, 1, 2].map((i) => (
            <div key={i} data-evo="wf" style={{ padding: u(10), background: C.panel, border: `1px solid ${C.line}` }}>
              <span style={{ display: "block", width: u(12), height: u(12), border: `1px solid ${C.lineStrong}` }} />
              <span style={bar("82%", 4, 0.2, { marginTop: u(14) })} />
              <span style={bar("64%", 3, 0.11, { marginTop: u(7) })} />
              <span style={bar("48%", 3, 0.11, { marginTop: u(6) })} />
            </div>
          ))}
        </div>
        {/* split section */}
        <div className="grid items-center" style={{ gridTemplateColumns: "1fr 1.1fr", gap: u(18), marginTop: u(28) }}>
          <ImageBox evo="wf" style={{ height: u(92) }} />
          <div data-evo="wf">
            <span style={bar("70%", 9, 0.26)} />
            <span style={bar("92%", 4, 0.12, { marginTop: u(12) })} />
            <span style={bar("80%", 4, 0.12, { marginTop: u(7) })} />
            <span style={bar("62%", 4, 0.12, { marginTop: u(7) })} />
          </div>
        </div>
        {/* footer */}
        <div
          data-evo="wf"
          className="flex items-center justify-between"
          style={{ marginTop: u(28), paddingTop: u(10), borderTop: `1px solid ${C.line}` }}
        >
          <span style={bar(u(52), 4, 0.14)} />
          <span style={bar(u(30), 4, 0.1)} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* t₃: terminal running an (illustrative) simulation                  */
/* ------------------------------------------------------------------ */

/** Hooks: tm-cmd, tm-c1, tm-l2, tm-l3, tm-fill, tm-count, tm-l4, tm-l5, tm-run, tm-exit. */
export function TerminalPane({ evo = "tm", style }: { evo?: string; style?: CSSProperties }) {
  return (
    <Pane
      evo={evo}
      style={style}
      decorative
      title="sim · zsh"
      meta={
        <span className="relative flex items-center whitespace-nowrap" style={{ color: C.dim }}>
          <span data-evo="tm-run" className="flex items-center" style={{ gap: u(6), color: C.signal, opacity: 0 }}>
            <span className="inline-block rounded-full" style={{ width: u(5), height: u(5), background: C.signal }} />
            running
          </span>
          <span data-evo="tm-exit" className="absolute right-0">
            exit 0
          </span>
        </span>
      }
    >
      <div className="font-mono" style={{ padding: `${u(10)} ${u(12)}`, color: C.fog, ...mono(10.5, 18.5) }}>
        <div className="truncate whitespace-pre">
          <span style={{ color: C.dim }}>$ </span>
          <span data-evo="tm-cmd" style={{ color: C.paper }}>
            {SIM_CMD}
          </span>
          <span data-evo="tm-c1" className="caret" style={{ visibility: "hidden", width: "0.5em", marginLeft: "0.1em" }} />
        </div>
        <div data-evo="tm-l2" className="truncate whitespace-pre" style={{ color: C.dim }}>
          {"  " + SIM_NOTE}
        </div>
        <div data-evo="tm-l3" className="flex items-center" style={{ gap: u(8), paddingLeft: "2ch" }}>
          <span className="relative flex-1 overflow-hidden" style={{ height: u(4), background: C.violetLo }}>
            <span data-evo="tm-fill" className="absolute inset-0 origin-left" style={{ background: C.violet }} />
          </span>
          <span data-evo="tm-count" className="tnum text-right" style={{ minWidth: "7ch", color: C.fog }}>
            {`${SIM_PATHS}/${SIM_PATHS}`}
          </span>
        </div>
        <div data-evo="tm-l4" className="flex items-center truncate" style={{ color: C.signal, gap: u(6), paddingLeft: "2ch" }}>
          <Check />
          {SIM_DONE}
        </div>
        <div data-evo="tm-l5" className="whitespace-pre">
          <span style={{ color: C.dim }}>$ </span>
          <span className="caret" style={{ width: "0.5em" }} />
        </div>
      </div>
    </Pane>
  );
}

/* ------------------------------------------------------------------ */
/* t₃: chart pane (Canvas2D, synthetic, click to resample)            */
/* ------------------------------------------------------------------ */

export function ChartPane({
  evo = "ch",
  style,
  chartRef,
}: {
  evo?: string;
  style?: CSSProperties;
  /** owned by the parent so motion code can drive reveal / sim */
  chartRef: RefObject<ChartState>;
}) {
  const bodyRef = useRef<HTMLButtonElement>(null);
  const runRef = useRef<HTMLSpanElement>(null);
  const runs = useRef(1);

  const resample = () => {
    const s = chartRef.current;
    s.seed += 1;
    s.fan = makeFan(s.seed);
    s.replayAt = -2;
    runs.current += 1;
    if (runRef.current) runRef.current.textContent = `run ${runs.current}`;
    // static (reduced-motion / paused) canvases redraw on pointer events only
    bodyRef.current?.querySelector("canvas")?.dispatchEvent(new PointerEvent("pointerleave"));
    // let the surrounding device re-run its terminal alongside the chart
    bodyRef.current?.dispatchEvent(new CustomEvent(RESAMPLE_EVENT, { bubbles: true }));
  };

  return (
    <Pane
      evo={evo}
      style={style}
      title={
        <>
          <span className="normal-case">S(t)</span> · simulated futures
        </>
      }
      meta={
        <span className="flex items-center whitespace-nowrap uppercase" style={{ gap: u(10) }}>
          <span ref={runRef} className="tnum" style={{ color: C.dim }}>
            run 1
          </span>
          <span style={{ color: C.violetHi }}>synthetic</span>
        </span>
      }
    >
      <button
        ref={bodyRef}
        type="button"
        onClick={resample}
        aria-label="Resample the simulated futures (synthetic data)"
        className="absolute inset-0 block h-full w-full text-left outline-offset-[-3px]"
        data-cursor="link"
        data-cursor-label="Resample"
      >
        <Canvas2D
          className="absolute inset-0 h-full w-full"
          draw={(f) => drawChart(f, chartRef.current)}
          cursor="link"
          cursorLabel="Resample"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 font-mono uppercase"
          style={{ height: u(18), color: C.dim, ...mono(8.5, 18, { letterSpacing: "0.08em" }) }}
        >
          <span className="absolute" style={{ left: u(8) }}>
            history
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: `calc(6px + (100% - 16px) * ${NOW_X})` }}>
            now
          </span>
          <span className="absolute" style={{ right: u(10) }}>
            simulated
          </span>
        </span>
      </button>
    </Pane>
  );
}

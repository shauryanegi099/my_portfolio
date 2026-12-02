/**
 * FIG. 3.3: Lazybull as a system (building.lazybull.system).
 *
 * Six modules in a left-to-right pipeline, plus the edge that makes it a
 * system: Learning feeds back into Strategy (violet, the highlight path).
 *
 * Two variants, chosen by CSS (SSR-safe), each a real ordered list:
 *   [data-sd="h"]  >= 1024px: horizontal pipeline, feedback arcs over the top
 *   [data-sd="v"]  <  1024px: vertical pipeline, feedback runs up the left
 *
 * Lines are SVG (1px, non-scaling); labels are HTML (crisp, wrapping, real
 * text), each line on a firm <Scrim> so the film never runs through the
 * small mono type (the Monte Carlo paths pass right behind both variants).
 * Packets ([data-sd-packet]) and node flashes ([data-sd-flash]) are hidden
 * at rest and only ever animated by the Lazybull timeline (packetLoop.ts)
 * while the diagram is on screen.
 */
import { building } from "@/content/story";
import { TONE } from "./sheets";
import Scrim from "./Scrim";

const SYSTEM = building.lazybull.system;
const N = SYSTEM.length;
const pad = (n: number) => String(n).padStart(2, "0");

const LINE = {
  fill: "none",
  strokeWidth: 1,
  vectorEffect: "non-scaling-stroke" as const,
  strokeLinecap: "square" as const,
};

/* ------------------------------------------------------------------ */
/* Horizontal geometry (viewBox units; the box keeps this aspect ratio) */
/* ------------------------------------------------------------------ */
const HW = 1200;
const HH = 236;
const STEP = HW / N; // 200
const LY = 112; // pipeline line
const TY = 30; // feedback route
const NS = 10; // node size
const R = 14; // corner radius
const hcx = (i: number) => i * STEP + NS / 2 + 0.5;

/**
 * Arrowhead continuing a path that ends at the tip (x, y): out along one
 * barb, back to the tip, out along the other. Deliberately the SAME subpath
 * as its edge: browsers restart the dash pattern at every subpath, so a
 * separate head (`M...`) would pop in the moment DrawSVG starts the edge
 * instead of when the line arrives. (One path = one stroke outline, so the
 * retraced barb does not double the stroke opacity.)
 */
const head = (x: number, y: number, ax: number, ay: number, bx: number, by: number) =>
  `L${ax} ${ay}L${x} ${y}L${bx} ${by}`;

const hEdge = (i: number) => {
  const a = hcx(i) + NS / 2 + 7;
  const b = hcx(i + 1) - NS / 2 - 7;
  return { rail: `M${a} ${LY}H${b}`, d: `M${a} ${LY}H${b}${head(b, LY, b - 6, LY - 4, b - 6, LY + 4)}` };
};
const hFeedback = () => {
  const from = hcx(N - 1);
  const to = hcx(1);
  const y0 = LY - NS / 2 - 6;
  const rail = `M${from} ${y0}V${TY + R}Q${from} ${TY} ${from - R} ${TY}H${to + R}Q${to} ${TY} ${to} ${TY + R}V${y0}`;
  return { rail, d: `${rail}${head(to, y0, to - 4, y0 - 6, to + 4, y0 - 6)}` };
};

/* ------------------------------------------------------------------ */
/* Vertical geometry (1:1 px)                                          */
/* ------------------------------------------------------------------ */
const ROW = 96;
const VW = 48;
const VH = ROW * (N - 1) + 24;
const VX = 32;
const vcy = (i: number) => i * ROW + 12;
const vEdge = (i: number) => {
  const a = vcy(i) + NS / 2 + 6;
  const b = vcy(i + 1) - NS / 2 - 6;
  return { rail: `M${VX} ${a}V${b}`, d: `M${VX} ${a}V${b}${head(VX, b, VX - 4, b - 6, VX + 4, b - 6)}` };
};
const vFeedback = () => {
  const from = vcy(N - 1);
  const to = vcy(1);
  const x0 = VX - NS / 2 - 5;
  const lx = 8;
  const r = 8;
  const rail = `M${x0} ${from}H${lx + r}Q${lx} ${from} ${lx} ${from - r}V${to + r}Q${lx} ${to} ${lx + r} ${to}H${x0}`;
  return { rail, d: `${rail}${head(x0, to, x0 - 6, to - 4, x0 - 6, to + 4)}` };
};

function Nodes({ cx, cy }: { cx: (i: number) => number; cy: (i: number) => number }) {
  return (
    <>
      {SYSTEM.map((m, i) => (
        <g key={m.id}>
          <rect
            data-sd-node={i}
            x={cx(i) - NS / 2}
            y={cy(i) - NS / 2}
            width={NS}
            height={NS}
            fill={TONE.void}
            stroke={TONE.paper}
            strokeOpacity={0.8}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <rect
            data-sd-flash={i}
            x={cx(i) - NS / 2}
            y={cy(i) - NS / 2}
            width={NS}
            height={NS}
            fill={TONE.violet}
            opacity={0}
          />
        </g>
      ))}
    </>
  );
}

function Packets() {
  return (
    <>
      <circle data-sd-packet="in" r={3} cx={0} cy={0} fill={TONE.paper} opacity={0} />
      <circle data-sd-packet="loop" r={3.5} cx={0} cy={0} fill={TONE.violet} opacity={0} />
    </>
  );
}

function Horizontal() {
  const fb = hFeedback();
  return (
    <div data-sd="h" className="relative hidden w-full lg:block" style={{ aspectRatio: `${HW} / ${HH}` }}>
      <svg
        viewBox={`0 0 ${HW} ${HH}`}
        className="absolute inset-0 h-full w-full"
        overflow="visible"
        aria-hidden="true"
      >
        {Array.from({ length: N - 1 }, (_, i) => {
          const e = hEdge(i);
          return (
            <g key={i}>
              <path data-sd-edge={i} d={e.d} stroke={TONE.paper} strokeOpacity={0.55} {...LINE} />
              <path data-sd-rail={i} d={e.rail} fill="none" stroke="none" />
            </g>
          );
        })}
        <path data-sd-edge="fb" d={fb.d} stroke={TONE.violet} {...LINE} />
        <path data-sd-rail="fb" d={fb.rail} fill="none" stroke="none" />
        <Nodes cx={hcx} cy={() => LY} />
        <Packets />
      </svg>

      <span
        data-sd-fblabel=""
        className="mono-label absolute -translate-x-1/2 -translate-y-full whitespace-nowrap pb-2 text-violet-hi"
        style={{ left: `${((hcx(1) + hcx(N - 1)) / 2 / HW) * 100}%`, top: `${(TY / HH) * 100}%` }}
      >
        <Scrim tone="firm">
          feedback · {SYSTEM[N - 1].label} → {SYSTEM[1].label}
        </Scrim>
      </span>

      <ol className="absolute inset-0">
        {SYSTEM.map((m, i) => (
          <li
            key={m.id}
            data-sd-item={i}
            className="absolute flex flex-col gap-2"
            style={{
              left: `${((i * STEP) / HW) * 100}%`,
              top: `${((LY + NS / 2 + 16) / HH) * 100}%`,
              width: `${((STEP - 22) / HW) * 100}%`,
            }}
          >
            <span className="mono-label -ml-[0.3em] text-paper">
              <Scrim tone="firm">
                <span className="tnum text-mute">{pad(i + 1)}</span> {m.label}
              </Scrim>
            </span>
            <span className="mono-text -ml-[0.3em] text-mute">
              <Scrim tone="firm">{m.note}</Scrim>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Vertical() {
  const fb = vFeedback();
  return (
    <div data-sd="v" className="relative lg:hidden">
      <svg
        viewBox={`0 0 ${VW} ${VH}`}
        width={VW}
        height={VH}
        className="absolute left-0 top-0"
        overflow="visible"
        aria-hidden="true"
      >
        {Array.from({ length: N - 1 }, (_, i) => {
          const e = vEdge(i);
          return (
            <g key={i}>
              <path data-sd-edge={i} d={e.d} stroke={TONE.paper} strokeOpacity={0.55} {...LINE} />
              <path data-sd-rail={i} d={e.rail} fill="none" stroke="none" />
            </g>
          );
        })}
        <path data-sd-edge="fb" d={fb.d} stroke={TONE.violet} {...LINE} />
        <path data-sd-rail="fb" d={fb.rail} fill="none" stroke="none" />
        <Nodes cx={() => VX} cy={vcy} />
        <Packets />
      </svg>
      <ol className="relative" style={{ paddingLeft: VW + 16 }}>
        {SYSTEM.map((m, i) => (
          <li
            key={m.id}
            data-sd-item={i}
            className="flex flex-col gap-1.5"
            style={i < N - 1 ? { height: ROW } : { minHeight: 24 }}
          >
            <span className="mono-label -ml-[0.3em] pt-[3px] text-paper">
              <Scrim tone="firm">
                <span className="tnum text-mute">{pad(i + 1)}</span> {m.label}
              </Scrim>
            </span>
            <span className="mono-text -ml-[0.3em] max-w-[34ch] text-mute">
              <Scrim tone="firm">{m.note}</Scrim>
            </span>
          </li>
        ))}
      </ol>
      <p data-sd-fblabel="" className="mono-label mt-8 text-violet-hi" style={{ paddingLeft: VW + 16 - 4 }}>
        <Scrim tone="firm">
          <span aria-hidden="true">↺ </span>feedback · {SYSTEM[N - 1].label} → {SYSTEM[1].label}
        </Scrim>
      </p>
    </div>
  );
}

export default function SystemDiagram() {
  return (
    <>
      <Horizontal />
      <Vertical />
    </>
  );
}

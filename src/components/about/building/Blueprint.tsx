/**
 * <Blueprint> renders one drawing sheet of FIG. 3.1 (see blueprint.ts).
 *
 * Pure markup. Every animatable part carries a data-bp attribute so the
 * Starscale timeline can find it; the markup itself is the FINAL state
 * (drawn, filled, built, shipped), which is what reduced-motion visitors and
 * the server render see.
 *
 * Layers, back to front:
 *   page fill -> construction grid (clipped by the build scan) -> block fills
 *   -> solid details -> outlines (frame, separators, details) -> dimensions
 *   -> component tags -> scan line -> hover highlight + hit areas
 */
import { Fragment } from "react";
import { TONE, type Detail, type Sheet } from "./sheets";

const STROKE = {
  vectorEffect: "non-scaling-stroke" as const,
  strokeWidth: 1,
  fill: "none",
};

function Outline({ d }: { d: Detail }) {
  const { x, y, w, h } = d.r;
  if (d.kind === "line") {
    return (
      <line
        data-draw=""
        x1={x}
        y1={y + h / 2}
        x2={x + w}
        y2={y + h / 2}
        stroke={TONE.paper}
        strokeOpacity={0.42}
        {...STROKE}
      />
    );
  }
  if (d.kind === "image") {
    return (
      <>
        <rect data-draw="" x={x} y={y} width={w} height={h} stroke={TONE.paper} strokeOpacity={0.5} {...STROKE} />
        <path
          data-draw=""
          data-bp="x"
          d={`M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}`}
          stroke={TONE.paper}
          strokeOpacity={0.16}
          opacity={0}
          {...STROKE}
        />
      </>
    );
  }
  return (
    <rect
      data-draw=""
      x={x}
      y={y}
      width={w}
      height={h}
      stroke={d.kind === "cta" ? TONE.violetHi : TONE.paper}
      strokeOpacity={d.kind === "cta" ? 0.75 : 0.5}
      {...STROKE}
    />
  );
}

function Solid({ d }: { d: Detail }) {
  const { x, y, w, h } = d.r;
  if (d.kind === "bar") return <rect x={x} y={y} width={w} height={h} fill={TONE.paper} fillOpacity={0.86} />;
  if (d.kind === "line") return <rect x={x} y={y} width={w} height={h} fill={TONE.fog} fillOpacity={0.42} />;
  if (d.kind === "image") return <rect x={x} y={y} width={w} height={h} fill={TONE.violetLo} fillOpacity={0.55} />;
  // the one accent
  return (
    <>
      <rect x={x} y={y} width={w} height={h} fill={TONE.violet} />
      <rect x={x + w * 0.22} y={y + h / 2 - 0.75} width={w * 0.56} height={1.5} fill={TONE.void} fillOpacity={0.8} />
    </>
  );
}

/** Architectural dimension tick: a short 45-degree slash. */
const tick = (x: number, y: number, s = 3.2) => `M${x - s} ${y + s}L${x + s} ${y - s}`;

export default function Blueprint({ sheet, className = "" }: { sheet: Sheet; className?: string }) {
  const { vbW, vbH, frame, blocks, cols, dimX, dimY, tagX, font } = sheet;
  const clipId = `bp-build-${sheet.id}`;
  const right = frame.x + frame.w;
  const bottom = frame.y + frame.h;
  const totalPx = blocks.reduce((a, b) => a + b.hPx, 0);

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      className={className}
      data-sheet={sheet.id}
      aria-hidden="true"
      fill="none"
      overflow="visible"
    >
      <defs>
        {/* the build scan reveals: grid stays visible only BELOW the scan line */}
        <clipPath id={clipId}>
          <rect data-bp="clip" x={frame.x} y={bottom} width={frame.w} height={0} />
        </clipPath>
      </defs>

      {/* page ground (design state) */}
      <rect data-bp="page" x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill={TONE.ink} />

      {/* construction grid */}
      <g data-bp="grid" clipPath={`url(#${clipId})`} opacity={0.6}>
        {cols.map((c, i) => (
          <rect key={i} data-bp="col" x={c.x} y={c.y} width={c.w} height={c.h} fill={TONE.violet} fillOpacity={0.05} />
        ))}
      </g>

      {/* block tones (design state) */}
      {blocks.map((b) => (
        <rect
          key={`f-${b.id}`}
          data-bp="fill"
          data-block={b.id}
          x={b.r.x}
          y={b.r.y}
          width={b.r.w}
          height={b.r.h}
          fill={b.fill}
        />
      ))}

      {/* solid details (design state) */}
      {blocks.map((b) => (
        <g key={`s-${b.id}`} data-bp="solid" data-block={b.id}>
          {b.details.map((d, i) => (
            <Solid key={i} d={d} />
          ))}
        </g>
      ))}

      {/* outlines */}
      <g data-bp="outlines">
        <rect
          data-bp="frame"
          x={frame.x}
          y={frame.y}
          width={frame.w}
          height={frame.h}
          stroke={TONE.paper}
          strokeOpacity={0.62}
          {...STROKE}
        />
        {blocks.map((b, i) => (
          <g key={`o-${b.id}`} data-bp="block" data-block={b.id}>
            {i < blocks.length - 1 && (
              <line
                data-bp="sep"
                x1={frame.x}
                y1={b.r.y + b.r.h}
                x2={right}
                y2={b.r.y + b.r.h}
                stroke={TONE.paper}
                strokeOpacity={0.4}
                {...STROKE}
              />
            )}
            <g data-bp="detail" opacity={0.3}>
              {b.details.map((d, j) => (
                <Outline key={j} d={d} />
              ))}
            </g>
          </g>
        ))}
      </g>

      {/* image size labels */}
      {blocks.map((b) =>
        b.details.map((d, j) =>
          d.kind === "image" && d.label ? (
            <text
              key={`il-${b.id}-${j}`}
              data-bp="imglabel"
              data-block={b.id}
              x={d.r.x + d.r.w / 2}
              y={d.r.y + d.r.h / 2 + font * 0.35}
              textAnchor="middle"
              className="font-mono"
              fontSize={font}
              fill={TONE.fog}
              fillOpacity={0.9}
            >
              {d.label}
            </text>
          ) : null,
        ),
      )}

      {/* overall width dimension (brief) */}
      <g data-bp="dim-top">
        <path
          data-draw=""
          d={`M${frame.x} ${dimY}H${right}M${frame.x} ${dimY - 5}V${frame.y - 5}M${right} ${dimY - 5}V${frame.y - 5}${tick(
            frame.x,
            dimY,
          )}${tick(right, dimY)}`}
          stroke={TONE.mute}
          {...STROKE}
        />
        <text
          data-bp="dimlabel"
          x={frame.x + frame.w / 2}
          y={dimY - 5}
          textAnchor="middle"
          className="font-mono"
          fontSize={font}
          fill={TONE.fog}
        >
          {sheet.pagePx} × {totalPx}
        </text>
      </g>

      {/* per-block height dimensions (wireframe) */}
      {blocks.map((b, i) => {
        const y0 = b.r.y;
        const y1 = b.r.y + b.r.h;
        const cy = (y0 + y1) / 2;
        return (
          <g key={`d-${b.id}`} data-bp="dim" data-block={b.id}>
            <path
              data-draw=""
              d={`M${dimX} ${y0}V${y1}${i === 0 ? `M${dimX - 5} ${y0}H${frame.x - 5}` : ""}M${dimX - 5} ${y1}H${
                frame.x - 5
              }${i === 0 ? tick(dimX, y0) : ""}${tick(dimX, y1)}`}
              stroke={TONE.mute}
              {...STROKE}
            />
            <text
              data-bp="dimlabel"
              x={dimX - 6}
              y={cy}
              transform={`rotate(-90 ${dimX - 6} ${cy})`}
              textAnchor="middle"
              className="font-mono"
              fontSize={font}
              fill={TONE.fog}
            >
              {b.hPx}
            </text>
          </g>
        );
      })}

      {/* component tags (build) */}
      {blocks.map((b) => {
        const cy = b.r.y + b.r.h / 2;
        return (
          <g key={`t-${b.id}`} data-bp="tag" data-block={b.id}>
            <path d={`M${right + 4} ${cy}H${tagX - 4}`} stroke={TONE.dim} {...STROKE} />
            <text
              x={tagX}
              y={cy + font * 0.35}
              className="font-mono"
              fontSize={font}
              fill={TONE.fog}
            >
              {b.id}
            </text>
          </g>
        );
      })}

      {/* build scan line (hidden at rest) */}
      <g data-bp="scan" opacity={0}>
        <path d={`M${frame.x - 8} 0H${right + 8}`} stroke={TONE.violet} {...STROKE} />
        <text
          data-bp="scanlabel"
          x={frame.x + 5}
          y={-5}
          className="font-mono"
          fontSize={font * 0.92}
          fill={TONE.violetHi}
        >
          y 0
        </text>
      </g>

      {/* inspection: highlight + hit areas (pointer) */}
      {blocks.map((b) => (
        <Fragment key={`h-${b.id}`}>
          <rect
            data-bp="hl"
            data-block={b.id}
            x={b.r.x + 0.5}
            y={b.r.y + 0.5}
            width={b.r.w - 1}
            height={b.r.h - 1}
            fill={TONE.violet}
            fillOpacity={0.08}
            stroke={TONE.violet}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            style={{ opacity: 0, transition: "opacity 0.3s cubic-bezier(0.16,1,0.3,1)" }}
            pointerEvents="none"
          />
          <rect
            data-bp="hit"
            data-block={b.id}
            x={b.r.x}
            y={b.r.y}
            width={b.r.w}
            height={b.r.h}
            fill="transparent"
            pointerEvents="all"
          />
        </Fragment>
      ))}
    </svg>
  );
}

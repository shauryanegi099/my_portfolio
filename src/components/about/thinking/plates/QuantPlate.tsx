"use client";

/**
 * Plate 02.5 — Galton board converging to a bell curve (see ../galton.ts).
 * Click / tap (or the button) releases a burst of 40 balls.
 */
import { useEffect, useState } from "react";
import Canvas2D from "@/components/ui/Canvas2D";
import { Equation } from "@/components/ui/Equation";
import type { PlateProps } from "../types";
import { createGaltonViz } from "../galton";
import { PlateActions, PlateButton, PlateReadout } from "../PlateControls";

export default function QuantPlate({ active }: PlateProps) {
  const [{ setup, draw, setActive, onDown, tap, burst, reset, bindN, bindS }] = useState(createGaltonViz);

  useEffect(() => {
    setActive(active);
  }, [setActive, active]);

  return (
    <div className="absolute inset-0" {...tap}>
      <Canvas2D
        className="absolute inset-0 h-full w-full"
        setup={setup}
        draw={draw}
        paused={!active}
        onPointerDown={onDown}
        touchAction="pan-x pan-y"
        label="Galton board. Balls fall through twelve rows of pegs into thirteen bins, and the histogram approaches the normal curve."
      />
      <PlateReadout>
        <span ref={bindN} className="text-paper">
          n = 0
        </span>
        <span ref={bindS}>μ ≈ – · σ ≈ –</span>
        <span className="mt-1.5 flex items-center gap-2 text-violet-hi">
          <span aria-hidden="true" className="h-px w-4 bg-violet" />
          <Equation name="normal" />
        </span>
      </PlateReadout>
      <PlateActions>
        <PlateButton onClick={reset} glyph="↺" label="Reset the board">
          Reset
        </PlateButton>
        <PlateButton onClick={burst} glyph="↓" label="Release a burst of 40 balls">
          Release 40
        </PlateButton>
      </PlateActions>
    </div>
  );
}

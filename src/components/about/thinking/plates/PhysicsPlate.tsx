"use client";

/**
 * Plate 02.3 — N-body gravity with trails (see ../gravity.ts).
 * The pointer is an extra mass (heavier while pressed / touched).
 */
import { useEffect, useState } from "react";
import Canvas2D from "@/components/ui/Canvas2D";
import type { PlateProps } from "../types";
import { createGravityViz } from "../gravity";
import { PlateActions, PlateButton, PlateReadout } from "../PlateControls";

export default function PhysicsPlate({ active }: PlateProps) {
  const [{ setup, draw, setActive, reset, bindN, bindE }] = useState(createGravityViz);

  useEffect(() => {
    setActive(active);
  }, [setActive, active]);

  return (
    <div className="absolute inset-0">
      <Canvas2D
        className="absolute inset-0 h-full w-full"
        setup={setup}
        draw={draw}
        paused={!active}
        cursor="hide"
        touchAction="pan-x pan-y"
        label="N-body gravity simulation. A central mass, four planets and a disc of test particles in orbit; the pointer adds a mass that pulls them."
      />
      <PlateReadout>
        <span ref={bindN}>N = 5 + 600</span>
        <span ref={bindE} className="text-paper">
          E = −0.0000
        </span>
      </PlateReadout>
      <PlateActions>
        <PlateButton onClick={reset} glyph="↺" label="Reset the orbits">
          Reset
        </PlateButton>
      </PlateActions>
    </div>
  );
}

"use client";

/**
 * Plate 02.1 — breadth-first search wavefront on a grid (see ../bfs.ts).
 * Pointer = source, click / drag = walls, tap (touch) = wall.
 */
import { useEffect, useState } from "react";
import Canvas2D from "@/components/ui/Canvas2D";
import type { PlateProps } from "../types";
import { createBfsViz } from "../bfs";
import { PlateActions, PlateButton, PlateReadout } from "../PlateControls";

export default function AlgorithmsPlate({ active }: PlateProps) {
  const [{ setup, draw, setActive, onDown, tap, reset, bindD, bindV }] = useState(createBfsViz);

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
        label="Breadth-first search on a grid. A wavefront spreads from the source cell one level at a time and routes around walls."
      />
      <PlateReadout>
        <span ref={bindD} className="text-paper">
          d = 0
        </span>
        <span ref={bindV}>visited 0</span>
      </PlateReadout>
      <PlateActions>
        <PlateButton onClick={reset} glyph="↺" label="Reset the grid walls">
          Reset
        </PlateButton>
      </PlateActions>
    </div>
  );
}

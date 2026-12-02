"use client";

/**
 * Lazy, client-only mount for the WebGL particle stage.
 * three.js / R3F are code-split out of the initial bundle and never SSR'd.
 * The stage is decorative (aria-hidden); the DOM carries all meaning.
 */
import dynamic from "next/dynamic";

const ParticleStage = dynamic(() => import("./ParticleStage"), {
  ssr: false,
  loading: () => null,
});

export default function StageMount() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 bg-void"
      data-stage-root=""
    >
      <ParticleStage />
    </div>
  );
}

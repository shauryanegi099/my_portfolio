"use client";

/**
 * <ParticleStage> — the one WebGL canvas behind /about: a particle film that
 * keeps reorganising itself into each chapter (dust → screen → lattice →
 * surface → blueprint → Monte Carlo paths → distribution → constellation →
 * network). Decorative: StageMount wraps it aria-hidden; the DOM carries all
 * meaning.
 *
 * This file is the React shell only:
 *   - device tier → particle count (26k / 14k / 7k), DPR cap; bloom and light
 *     trails (high only)
 *   - pauses the frame loop while the page is hidden
 *   - fails quietly: no WebGL2 → nothing; context lost → hidden, back on
 *     restore, removed if it never comes back; render errors → nothing
 *   - reduced motion → on-demand frames, frozen film (see StageEngine)
 * The film itself lives in StageEngine (imperative, no React state per frame).
 */
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { HalfFloatType, type PerspectiveCamera } from "three";
import { env, usePrefersReducedMotion } from "@/lib/hooks";
import { StageEngine, type Tier } from "./StageEngine";
import { TrailEffect } from "./TrailEffect";

type GlStatus = "ok" | "lost" | "dead";

class StageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // Decorative layer: the void background stays, the story still reads.
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Engine({ tier, reduced }: { tier: Tier; reduced: boolean }) {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const engine = useRef<StageEngine | null>(null);

  useEffect(() => {
    const e = new StageEngine({ scene, camera: camera as PerspectiveCamera, invalidate, tier, reduced });
    engine.current = e;
    invalidate();
    return () => {
      e.dispose();
      engine.current = null;
    };
  }, [scene, camera, invalidate, tier, reduced]);

  useFrame((state, delta) => {
    engine.current?.frame(state, delta);
  });
  return null;
}

/**
 * High tier only. Static props: nothing here is mutated per frame from React.
 * (The trail effect reads stageBus.trail inside its own update.)
 */
function Finish() {
  const trail = useMemo(() => new TrailEffect(), []);
  useEffect(() => () => trail.dispose(), [trail]);
  return (
    <EffectComposer multisampling={0} frameBufferType={HalfFloatType}>
      <primitive object={trail} dispose={null} />
      <Bloom mipmapBlur intensity={0.6} luminanceThreshold={0.2} luminanceSmoothing={0.25} radius={0.7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

const hasWebGL2 = () => typeof window !== "undefined" && typeof window.WebGL2RenderingContext !== "undefined";

export default function ParticleStage() {
  const [tier] = useState<Tier>(() => env.tier());
  const [supported] = useState(hasWebGL2);
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const [status, setStatus] = useState<GlStatus>("ok");
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);

  // pause while the tab is hidden
  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // context loss: hide and wait for a restore; give up quietly if none comes
  useEffect(() => {
    if (!canvasEl) return;
    let timer = 0;
    const onLost = () => {
      setStatus("lost");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setStatus("dead"), 4000);
    };
    const onRestored = () => {
      window.clearTimeout(timer);
      setStatus("ok");
    };
    canvasEl.addEventListener("webglcontextlost", onLost);
    canvasEl.addEventListener("webglcontextrestored", onRestored);
    return () => {
      window.clearTimeout(timer);
      canvasEl.removeEventListener("webglcontextlost", onLost);
      canvasEl.removeEventListener("webglcontextrestored", onRestored);
    };
  }, [canvasEl]);

  if (!supported || status === "dead") return null;

  return (
    <StageBoundary>
      <Canvas
        style={{ opacity: status === "ok" ? 1 : 0 }}
        dpr={[1, tier === "high" ? 1.75 : 1.25]}
        gl={{ antialias: false, alpha: false, powerPreference: "high-performance", stencil: false }}
        camera={{ fov: 35, near: 0.1, far: 220, position: [0, 0.6, 24] }}
        frameloop={!visible || status !== "ok" ? "never" : reduced ? "demand" : "always"}
        resize={{ scroll: false }}
        onCreated={({ gl }) => {
          gl.setClearColor("#050506", 1);
          setCanvasEl(gl.domElement);
        }}
      >
        <Engine tier={tier} reduced={reduced} />
        {tier === "high" && <Finish />}
      </Canvas>
    </StageBoundary>
  );
}

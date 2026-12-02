"use client";

/**
 * Custom cursor (desktop / fine pointer only).
 *
 * A precise dot that tracks the pointer exactly, and a ring that trails it on
 * the shared GSAP clock (quickTo). Contextual via data attributes:
 *
 *   data-cursor="link"            ring grows (default for a, button)
 *   data-cursor="drag"            ring grows + "drag" label
 *   data-cursor="hide"            cursor hidden (e.g. over a canvas that draws its own)
 *   data-cursor="crosshair"       ring becomes a crosshair (precision areas / viz)
 *   data-cursor-label="Open"      shows a mono label inside the ring
 *
 * The native cursor is hidden only after mount (html.has-custom-cursor), so if
 * JS fails the user keeps the system cursor.
 */
import { useEffect, useRef } from "react";
import { gsap } from "@/lib/gsap";
import { useFinePointer, usePrefersReducedMotion } from "@/lib/hooks";

type Mode = "default" | "link" | "drag" | "hide" | "crosshair";

export default function Cursor() {
  const fine = useFinePointer();
  const reduce = usePrefersReducedMotion();
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const crossRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!fine) return;
    const dot = dotRef.current!;
    const ring = ringRef.current!;
    const label = labelRef.current!;
    const cross = crossRef.current!;
    const html = document.documentElement;
    html.classList.add("has-custom-cursor");

    gsap.set([dot, ring], { xPercent: -50, yPercent: -50, x: -100, y: -100 });

    const dotX = gsap.quickSetter(dot, "x", "px");
    const dotY = gsap.quickSetter(dot, "y", "px");
    const ringDur = reduce ? 0.001 : 0.42;
    const ringX = gsap.quickTo(ring, "x", { duration: ringDur, ease: "power3.out" });
    const ringY = gsap.quickTo(ring, "y", { duration: ringDur, ease: "power3.out" });

    let mode: Mode = "default";
    let visible = false;

    const setMode = (next: Mode, text: string | null) => {
      if (next === mode && (label.textContent || "") === (text || "")) return;
      mode = next;
      label.textContent = text || "";
      const hasLabel = !!text;
      const scale =
        next === "hide" ? 0 : next === "drag" || hasLabel ? 2.6 : next === "link" ? 1.8 : next === "crosshair" ? 1.25 : 1;
      gsap.to(ring, {
        scale,
        opacity: next === "hide" ? 0 : 1,
        borderColor: next === "crosshair" ? "rgba(139,123,255,0.0)" : "rgba(236,235,230,0.55)",
        backgroundColor: hasLabel || next === "drag" ? "rgba(236,235,230,0.92)" : "rgba(236,235,230,0)",
        duration: 0.5,
        ease: "glide",
        overwrite: "auto",
      });
      gsap.to(dot, { scale: next === "hide" || hasLabel || next === "drag" ? 0 : 1, duration: 0.3, overwrite: "auto" });
      gsap.to(cross, { opacity: next === "crosshair" ? 1 : 0, duration: 0.3, overwrite: "auto" });
      gsap.to(label, { opacity: hasLabel || next === "drag" ? 1 : 0, duration: 0.25, overwrite: "auto" });
      if (next === "drag" && !hasLabel) label.textContent = "drag";
    };

    const resolve = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (!el) return setMode("default", null);
      const tagged = el.closest<HTMLElement>("[data-cursor], [data-cursor-label]");
      if (tagged) {
        const m = (tagged.dataset.cursor as Mode | undefined) || "link";
        return setMode(m, tagged.dataset.cursorLabel || null);
      }
      if (el.closest("a, button, [role='button'], summary, label, select")) return setMode("link", null);
      setMode("default", null);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (!visible) {
        visible = true;
        gsap.to([dot, ring], { opacity: 1, duration: 0.3 });
        gsap.set(ring, { x: e.clientX, y: e.clientY });
      }
      dotX(e.clientX);
      dotY(e.clientY);
      ringX(e.clientX);
      ringY(e.clientY);
    };
    const onOver = (e: PointerEvent) => resolve(e.target);
    const onLeaveWindow = (e: MouseEvent) => {
      if (!e.relatedTarget) {
        visible = false;
        gsap.to([dot, ring], { opacity: 0, duration: 0.3 });
      }
    };
    const onDown = () => gsap.to(ring, { scale: "*=0.82", duration: 0.18, ease: "power2.out" });
    const onUp = (e: PointerEvent) => resolve(e.target);

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("mouseout", onLeaveWindow);
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });

    return () => {
      html.classList.remove("has-custom-cursor");
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("mouseout", onLeaveWindow);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      gsap.killTweensOf([dot, ring, label, cross]);
    };
  }, [fine, reduce]);

  if (!fine) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[95]">
      <div
        ref={ringRef}
        className="absolute left-0 top-0 flex h-9 w-9 items-center justify-center rounded-full border opacity-0"
        style={{ borderColor: "rgba(236,235,230,0.55)", mixBlendMode: "difference" }}
      >
        <div ref={crossRef} className="absolute inset-0 opacity-0">
          <span className="absolute left-1/2 top-[-6px] h-[10px] w-px -translate-x-1/2 bg-paper" />
          <span className="absolute bottom-[-6px] left-1/2 h-[10px] w-px -translate-x-1/2 bg-paper" />
          <span className="absolute left-[-6px] top-1/2 h-px w-[10px] -translate-y-1/2 bg-paper" />
          <span className="absolute right-[-6px] top-1/2 h-px w-[10px] -translate-y-1/2 bg-paper" />
        </div>
        <span
          ref={labelRef}
          className="font-mono text-[4.6px] uppercase tracking-[0.06em] text-void opacity-0"
          style={{ mixBlendMode: "normal" }}
        />
      </div>
      <div
        ref={dotRef}
        className="absolute left-0 top-0 h-[5px] w-[5px] rounded-full bg-paper opacity-0"
        style={{ mixBlendMode: "difference", willChange: "transform" }}
      />
    </div>
  );
}

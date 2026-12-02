"use client";

/**
 * <VanishingField> — mounts FIG. 5 (see ./vanishing.ts) behind the gateway.
 *
 * Wiring, all outside React state:
 *   anchorRef   the vanishing point sits behind this element's centre (the
 *               CTA's arrow); re-measured on resize and once fonts land. The
 *               Magnetic wrapper's live x/y (read from GSAP's cache, no layout
 *               read) is added every frame, so the vanishing point follows the
 *               link when it is pulled toward the cursor.
 *   triggerRef  the CTA: hover / focus pulls the field in, press / click
 *               overdrives it while the power-cycle transition closes.
 *   hostRef     the section: a mouse anywhere over it moves a tiny camera
 *               (near points shift more than far ones).
 *   readoutRef  receives `dz/dt = …  (vp …, …)`.
 *
 * Decorative canvas (aria-hidden). Pauses offscreen (Canvas2D). Reduced
 * motion: a single still frame; hovering the link redraws it once with
 * longer streaks (a state change, not motion).
 */
import { useEffect, useRef, type RefObject } from "react";
import Canvas2D, { type CanvasSize, type Frame, type Pointer } from "@/components/ui/Canvas2D";
import { gsap } from "@/lib/gsap";
import { createVanishing, type Vanishing } from "./vanishing";

/** Class given to the <Magnetic> wrapper so the field can follow its offset. */
export const MAGNET_CLASS = "gate-magnet";

type Props = {
  className?: string;
  hostRef: RefObject<HTMLElement | null>;
  anchorRef: RefObject<HTMLElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
  readoutRef?: RefObject<HTMLElement | null>;
};

function getSim(ref: RefObject<Vanishing | null>) {
  if (!ref.current) ref.current = createVanishing();
  return ref.current;
}

/** Magnetic offset of the CTA right now (GSAP's cached transform). */
function magnetOffset(el: HTMLElement | null) {
  if (!el) return { x: 0, y: 0 };
  return { x: Number(gsap.getProperty(el, "x")) || 0, y: Number(gsap.getProperty(el, "y")) || 0 };
}

/** Vanishing point in canvas px: the anchor's centre, minus the magnet offset. */
function measure(wrap: HTMLElement | null, anchor: HTMLElement | null, magnetEl: HTMLElement | null) {
  const canvas = wrap?.querySelector("canvas");
  if (!canvas || !anchor) return null;
  const c = canvas.getBoundingClientRect();
  const a = anchor.getBoundingClientRect();
  if (!a.width && !a.height) return null;
  const m = magnetOffset(magnetEl);
  return { x: a.left + a.width / 2 - c.left - m.x, y: a.top + a.height / 2 - c.top - m.y };
}

export default function VanishingField({ className = "", hostRef, anchorRef, triggerRef, readoutRef }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const simRef = useRef<Vanishing | null>(null);
  const magnetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const trigger = triggerRef.current;
    const wrap = wrapRef.current;
    const canvas = wrap?.querySelector("canvas");
    if (!host || !trigger || !wrap || !canvas) return;
    const magnetEl = trigger.closest<HTMLElement>(`.${MAGNET_CLASS}`);
    magnetRef.current = magnetEl;
    const sim = getSim(simRef);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Canvas2D draws a still frame on canvas pointer events when it isn't looping
    const still = () => {
      if (reduced) canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: -1e4, clientY: -1e4 }));
    };

    let hovered = false;
    let focused = false;
    let fired = false;
    let firedTimer = 0;
    const settle = () => {
      if (fired) return;
      sim.setPull(hovered || focused ? 1 : 0);
      still();
    };
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      hovered = true;
      settle();
    };
    const onLeave = () => {
      hovered = false;
      settle();
    };
    const onFocus = () => {
      focused = true;
      settle();
    };
    const onBlur = () => {
      focused = false;
      settle();
    };
    // touch: a press pulls before the tap navigates
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch" && !fired) sim.setPull(1.4);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") settle();
    };
    // the link was followed: overdrive while the transition closes over the field
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      fired = true;
      sim.setPull(2.6);
      still();
      window.clearTimeout(firedTimer);
      firedTimer = window.setTimeout(() => {
        fired = false;
        settle();
      }, 2400);
    };

    // a mouse anywhere over the scene nudges the camera
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      sim.setCamera((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    };
    const onHostLeave = () => sim.setCamera(0, 0);

    const remeasure = () => {
      const vp = measure(wrap, anchorRef.current, magnetEl);
      if (!vp) return;
      sim.setVanishingPoint(vp.x, vp.y);
      still();
    };
    const ro = new ResizeObserver(remeasure);
    ro.observe(trigger);
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) remeasure();
    });

    trigger.addEventListener("pointerenter", onEnter);
    trigger.addEventListener("pointerleave", onLeave);
    trigger.addEventListener("focus", onFocus);
    trigger.addEventListener("blur", onBlur);
    trigger.addEventListener("pointerdown", onDown, { passive: true });
    trigger.addEventListener("pointerup", onUp, { passive: true });
    trigger.addEventListener("pointercancel", onUp, { passive: true });
    trigger.addEventListener("click", onClick);
    if (!reduced) {
      host.addEventListener("pointermove", onMove, { passive: true });
      host.addEventListener("pointerleave", onHostLeave, { passive: true });
    }

    return () => {
      alive = false;
      window.clearTimeout(firedTimer);
      ro.disconnect();
      trigger.removeEventListener("pointerenter", onEnter);
      trigger.removeEventListener("pointerleave", onLeave);
      trigger.removeEventListener("focus", onFocus);
      trigger.removeEventListener("blur", onBlur);
      trigger.removeEventListener("pointerdown", onDown);
      trigger.removeEventListener("pointerup", onUp);
      trigger.removeEventListener("pointercancel", onUp);
      trigger.removeEventListener("click", onClick);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onHostLeave);
    };
  }, [hostRef, triggerRef, anchorRef]);

  const setup = (s: CanvasSize & { pointer: Pointer; reduced: boolean }) => {
    const magnetEl = magnetRef.current ?? triggerRef.current?.closest<HTMLElement>(`.${MAGNET_CLASS}`) ?? null;
    const vp = measure(wrapRef.current, anchorRef.current, magnetEl);
    getSim(simRef).setup(s, vp ?? { x: s.w * 0.8, y: s.h * 0.72 });
  };
  const draw = (f: Frame) => {
    const m = magnetOffset(magnetRef.current);
    getSim(simRef).draw(f, m.x, m.y, readoutRef?.current ?? null);
  };

  return (
    <div ref={wrapRef} className={className}>
      <Canvas2D className="absolute inset-0 h-full w-full" setup={setup} draw={draw} dprCap={1.75} cursor="default" />
    </div>
  );
}

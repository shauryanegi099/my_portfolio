"use client";

/**
 * Single place where GSAP plugins are registered. Import GSAP from HERE,
 * never from "gsap" directly, so every plugin is guaranteed registered.
 *
 *   import { gsap, ScrollTrigger, SplitText, useGSAP } from "@/lib/gsap";
 *
 * All Club plugins ship free in gsap >= 3.13 (SplitText, ScrambleText,
 * DrawSVG, MorphSVG, MotionPath, CustomEase, Flip, Observer...).
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { CustomEase } from "gsap/CustomEase";
import { Flip } from "gsap/Flip";
import { Observer } from "gsap/Observer";
import { useGSAP } from "@gsap/react";

let registered = false;

if (typeof window !== "undefined" && !registered) {
  gsap.registerPlugin(
    ScrollTrigger,
    SplitText,
    ScrambleTextPlugin,
    DrawSVGPlugin,
    MotionPathPlugin,
    CustomEase,
    Flip,
    Observer,
    useGSAP,
  );

  // Signature eases (see DESIGN.md -> Motion).
  // "glide": fast attack, long luxurious settle (~expo.out but softer tail).
  CustomEase.create("glide", "0.16, 1, 0.3, 1");
  // "swift": symmetric, decisive in-out for transitions and wipes.
  CustomEase.create("swift", "0.65, 0, 0.35, 1");
  // "snap": aggressive in-out for overlay wipes.
  CustomEase.create("snap", "0.7, 0, 0.2, 1");

  gsap.defaults({ ease: "glide", duration: 1 });

  // Mobile: don't refresh every time the URL bar shows/hides.
  ScrollTrigger.config({ ignoreMobileResize: true });

  registered = true;
}

export {
  gsap,
  ScrollTrigger,
  SplitText,
  ScrambleTextPlugin,
  DrawSVGPlugin,
  MotionPathPlugin,
  CustomEase,
  Flip,
  Observer,
  useGSAP,
};

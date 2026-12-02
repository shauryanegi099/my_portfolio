/**
 * CAMERA CHOREOGRAPHY: one pose per formation.
 *
 * A pose is described by what it frames, not where the camera sits: a target,
 * a viewing direction, the width/height that must fit, and an optional
 * off-centre shift (landscape compositions leave room for left-anchored
 * type). The distance is solved for the live aspect ratio, so the same film
 * composes itself for a 1440×900 desktop and a 390×844 phone.
 */
import { Vector3 } from "three";

export type Pose = { pos: Vector3; target: Vector3; fov: number; fogNear: number; fogFar: number };

export type PoseCtx = {
  aspect: number;
  portrait: boolean;
  /** progress through the owning section, 0..1 */
  prog: number;
  /** viewport heights scrolled past the owning section's start (unclamped) */
  track: number;
  /** Monte Carlo reveal, 0..1 */
  reveal: number;
  /** opening scroll progress, 0..1 */
  open: number;
  /** chapter 02: fractional plate index, 0..4 */
  plate: number;
};

type V3 = [number, number, number];
type Spec = {
  target: V3;
  dir: V3;
  w: number;
  h: number;
  fov: number;
  shiftX?: number;
  shiftY?: number;
  fog?: [number, number];
};

export const makePose = (): Pose => ({ pos: new Vector3(), target: new Vector3(), fov: 35, fogNear: 10, fogFar: 30 });

const UP = new Vector3(0, 1, 0);
const _dir = new Vector3();
const _right = new Vector3();

function solve(s: Spec, aspect: number, out: Pose) {
  const tanH = Math.tan((s.fov * Math.PI) / 360);
  const d = Math.max(s.w / (2 * tanH * aspect), s.h / (2 * tanH));
  _dir.set(s.dir[0], s.dir[1], s.dir[2]).normalize();
  out.target.set(s.target[0], s.target[1], s.target[2]);
  out.pos.copy(out.target).addScaledVector(_dir, d);
  if (s.shiftX || s.shiftY) {
    _right.crossVectors(UP, _dir).normalize();
    const tx = -(s.shiftX ?? 0) * 2 * tanH * d * aspect;
    const ty = -(s.shiftY ?? 0) * 2 * tanH * d;
    out.pos.addScaledVector(_right, tx);
    out.target.addScaledVector(_right, tx);
    out.pos.y += ty;
    out.target.y += ty;
  }
  out.fov = s.fov;
  const [fn, ff] = s.fog ?? [0.85, 2.6];
  out.fogNear = d * fn;
  out.fogFar = d * ff;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
/** 1 at plate `i`, easing to 0 one plate away. */
const bump = (plate: number, i: number) => smooth(Math.max(0, 1 - Math.abs(plate - i)));

export function poseFor(k: number, c: PoseCtx, out: Pose) {
  const P = c.portrait;
  let s: Spec;
  switch (k) {
    case 0: {
      // dust: the camera flies forward into the volume as the opening scrolls away
      const o = smooth(c.open);
      s = {
        target: [0, -0.55 + 0.25 * o, -3.5 - 6.5 * o],
        dir: [0, 0.17 - 0.08 * o, 1],
        w: P ? 4.8 : 13,
        h: P ? 8 : 7.6,
        fov: 36 + 5 * o,
        fog: [0.7, 4.4],
      };
      break;
    }
    case 1: {
      // The CRT is the hero of the beat between the opening and chapter 01,
      // formed above where the title card arrives. The camera then drops with
      // the page (0.9× its speed, a deeper layer) and looks up, carrying it out
      // through the top edge before the type can reach it; the chapter's DOM
      // device then has the stage to itself.
      if (P) {
        // portrait: it rises into place as it forms, in the band between the
        // opening statement and the chapter label, and never stops tracking
        const look = smooth(Math.min(Math.max(c.track, 0), 1));
        s = {
          target: [0, 0.1, -0.3],
          dir: [0.16 * look, 0.06 - 0.24 * look, 1],
          w: 8.6,
          h: 5.8,
          fov: 40,
          shiftY: Math.min(Math.max(-0.02 + 0.9 * c.track, -0.45), 1),
        };
        break;
      }
      // landscape: it holds for a breath, then tracks
      const t = Math.max(0, c.track - 0.1);
      const look = smooth(Math.min(t, 1));
      s = {
        target: [0, 0.1, -0.3],
        dir: [0.42 - 0.1 * look, 0.07 - 0.32 * look, 1],
        w: 11,
        h: 9.4,
        fov: 34,
        shiftX: 0.12,
        shiftY: 0.13 + Math.min(0.9 * t, 0.9),
      };
      break;
    }
    case 2:
      s = P
        ? { target: [0, -0.1, -0.6], dir: [-0.22, 0.12, 1], w: 4.6, h: 8.6, fov: 40 }
        : { target: [0, -0.1, -1.2], dir: [-0.3, 0.16, 1], w: 12, h: 7.2, fov: 35 };
      break;
    case 3: {
      // surface: a slow orbit while the plates scroll past. Each plate's
      // mathematics is read from its own angle: the BFS wavefront from high
      // above (it is a plan view), the bell curve from low and in front (it
      // is a profile), the others in between.
      const yaw = (-0.42 + 0.84 * c.prog) * (1 - 0.55 * bump(c.plate, 4) - 0.35 * bump(c.plate, 0));
      const pitch = 0.55 + 0.75 * bump(c.plate, 0) - 0.05 * bump(c.plate, 2) + 0.07 * bump(c.plate, 3) - 0.2 * bump(c.plate, 4);
      s = {
        target: [0, -0.9, -1.8],
        dir: [Math.sin(yaw), pitch, Math.cos(yaw)],
        w: P ? 4 : 11.2,
        h: 6.4,
        fov: 36,
        // landscape: the drawing sits behind the plate's figure (the right
        // half), which leaves the text column a calm ground
        shiftX: P ? 0 : 0.17,
        fog: [0.7, 2.4],
      };
      break;
    }
    case 4:
      s = P
        ? { target: [0, 0, 0], dir: [0.1, 0.1, 1], w: 4.2, h: 8.4, fov: 40 }
        : { target: [0.3, -0.35, 0], dir: [0.16, 0.12, 1], w: 10.6, h: 6.6, fov: 34 };
      break;
    case 5:
      // paths: the frame drifts with the simulation front
      s = P
        ? { target: [0.1, -0.2 + 0.8 * c.reveal, 0], dir: [0.12, 0.05, 1], w: 3.3, h: 7.8, fov: 42 }
        : { target: [-0.5 + 0.8 * c.reveal, -0.15, 0], dir: [0.1, 0.05, 1], w: 10.6, h: 6.4, fov: 35 };
      break;
    case 6:
      s = P
        ? { target: [0.1, -0.7, 0], dir: [0.3, 0.3, 1], w: 3.4, h: 7.6, fov: 42 }
        : { target: [-0.4, -0.15, 0], dir: [0.38, -0.08, 1], w: 10.2, h: 6.4, fov: 35 };
      break;
    case 7:
      s = P
        ? { target: [0, 0, -0.8], dir: [0, 0.03, 1], w: 3.4, h: 7.8, fov: 40 }
        : { target: [0, -0.05, -0.9], dir: [0, 0.04, 1], w: 11, h: 6.4, fov: 35, fog: [0.8, 2.4] };
      break;
    case 9: {
      // title card: square on, deep in the dust the opening flies into, with
      // the slowest of push-ins while it holds
      const o = smooth(c.open);
      s = P
        ? { target: [0, 0.3, -9], dir: [0, 0.04, 1], w: 4.9 - 0.4 * o, h: 8.6, fov: 40, fog: [0.6, 3.4] }
        : { target: [0, 0.1, -9], dir: [0.07 - 0.14 * o, 0.05, 1], w: 12.6 - 1.8 * o, h: 6.6, fov: 34, fog: [0.6, 3.4] };
      break;
    }
    default: {
      // network: the one time the camera pulls BACK. Through the last chapter
      // it rises and withdraws, so the system is finally seen whole, from
      // outside, still running.
      const o = smooth(c.prog);
      s = P
        ? { target: [0, 0, 0], dir: [0, 0.12 + 0.3 * o, 1], w: 5.2 + 3.4 * o, h: 9.2 + 5.6 * o, fov: 40, fog: [0.85, 3.2] }
        : { target: [0, -0.1, 0], dir: [0.1 * o, 0.12 + 0.34 * o, 1], w: 9.8 + 7.4 * o, h: 7.6 + 5.2 * o, fov: 36 + 3 * o, fog: [0.85, 3.2] };
    }
  }
  solve(s, c.aspect, out);
}

export function lerpPose(a: Pose, b: Pose, t: number, out: Pose) {
  out.pos.lerpVectors(a.pos, b.pos, t);
  out.target.lerpVectors(a.target, b.target, t);
  out.fov = a.fov + (b.fov - a.fov) * t;
  out.fogNear = a.fogNear + (b.fogNear - a.fogNear) * t;
  out.fogFar = a.fogFar + (b.fogFar - a.fogFar) * t;
}

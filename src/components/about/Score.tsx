"use client";

/**
 * <Score> — the film's sound, synthesised live. No audio files.
 *
 * Off until the reader turns it on ("Sound" in the header or the index): a
 * browser only lets a page make sound after a gesture, and a page that makes
 * sound uninvited is rude. Once on, it follows the film through stageBus:
 *
 *   chapter      a three-note pad (root, fifth, a colour above), one chord per
 *                chapter, gliding between them. Suspended chords throughout;
 *                the last chapter resolves to major.
 *   flight       the pad's filter opens while the film is in flight
 *                (stageBus.trail) and closes when it rests
 *   fly-through  band-passed noise that rises with stageBus.warp
 *   shockwave    a low hit on stageBus.pulse()
 *   plates       a short tick when Chapter 02 changes plate
 *
 * Everything is a few oscillators through one filter and a feedback delay,
 * kept deliberately quiet. Parameters are set ~20 times a second with
 * setTargetAtTime (no zipper noise, no React state). The context is suspended
 * while the tab is hidden and closed on unmount.
 */
import { useEffect } from "react";
import { subscribeChapters } from "./hud/tracker";
import { stageBus } from "./stage/stageBus";

/** The header and the index fire this; the score toggles on it. */
export const SOUND_EVENT = "about:sound";
/** Fired on every change so controls can show the state. detail: { on } */
export const SOUND_STATE_EVENT = "about:sound-state";

/** One chord per stop (Hz): opening, chapters 01 to 05. */
const CHORDS: readonly [number, number, number][] = [
  [73.42, 110.0, 164.81], // D2 A2 E3   Dsus2: open, expectant
  [87.31, 130.81, 196.0], // F2 C3 G3   Fsus2: warm
  [110.0, 164.81, 246.94], // A2 E3 B3  Asus2: bright, curious
  [98.0, 146.83, 220.0], // G2 D3 A3    Gsus2: forward
  [116.54, 174.61, 261.63], // Bb2 F3 C4 Bbsus2: still
  [73.42, 110.0, 185.0], // D2 A2 F#3   D major: home
];
const MASTER = 0.22;

type Engine = { toggle: () => void; dispose: () => void; isOn: () => boolean };

function createEngine(): Engine | null {
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  let ctx: AudioContext | null = null;
  let on = false;
  let chapter = 0;
  let timer = 0;
  let lastPlate = -1;
  let master: GainNode | null = null;
  let filter: BiquadFilterNode | null = null;
  let whoosh: GainNode | null = null;
  let whooshBand: BiquadFilterNode | null = null;
  let voices: OscillatorNode[] = [];
  let offPulse: (() => void) | null = null;
  let offChapters: (() => void) | null = null;

  const build = () => {
    const c = new Ctor();
    ctx = c;
    const now = c.currentTime;

    master = c.createGain();
    master.gain.value = 0;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    master.connect(limiter).connect(c.destination);

    /* the pad: three oscillators → one low-pass → dry + a feedback delay */
    filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    const pad = c.createGain();
    pad.gain.value = 0.5;
    filter.connect(pad);
    pad.connect(master);

    const delay = c.createDelay(1.5);
    delay.delayTime.value = 0.41;
    const feedback = c.createGain();
    feedback.gain.value = 0.46;
    const damp = c.createBiquadFilter();
    damp.type = "lowpass";
    damp.frequency.value = 1500;
    const wet = c.createGain();
    wet.gain.value = 0.42;
    pad.connect(delay);
    delay.connect(damp).connect(feedback).connect(delay);
    delay.connect(wet).connect(master);

    // slow breath on the pad
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoDepth = c.createGain();
    lfoDepth.gain.value = 0.07;
    lfo.connect(lfoDepth).connect(pad.gain);
    lfo.start(now);

    const chord = CHORDS[chapter] ?? CHORDS[0];
    const levels = [0.5, 0.3, 0.16];
    const types: OscillatorType[] = ["sine", "sine", "triangle"];
    voices = chord.map((f, i) => {
      const o = c.createOscillator();
      o.type = types[i];
      o.frequency.value = f;
      o.detune.value = i === 2 ? 4 : i === 1 ? -3 : 0;
      const g = c.createGain();
      g.gain.value = levels[i];
      o.connect(g).connect(filter as BiquadFilterNode);
      o.start(now);
      return o;
    });

    /* air: looped noise through a band-pass, for the fly-throughs */
    const len = c.sampleRate * 2;
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    const noise = c.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    whooshBand = c.createBiquadFilter();
    whooshBand.type = "bandpass";
    whooshBand.frequency.value = 500;
    whooshBand.Q.value = 0.9;
    whoosh = c.createGain();
    whoosh.gain.value = 0;
    noise.connect(whooshBand).connect(whoosh).connect(master);
    noise.start(now);

    offPulse = stageBus.onPulse((strength) => hit(strength));
    offChapters = subscribeChapters({
      onActive: (index) => {
        chapter = index;
        retune();
      },
    });
  };

  const retune = () => {
    if (!ctx) return;
    const chord = CHORDS[chapter] ?? CHORDS[0];
    const t = ctx.currentTime;
    voices.forEach((o, i) => o.frequency.setTargetAtTime(chord[i], t, 0.9));
  };

  /** the shockwave: a sine that falls an octave, fast */
  const hit = (strength: number) => {
    if (!ctx || !on || !master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(92, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.min(0.9, 0.35 + 0.5 * strength), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 1.2);
  };

  const tick = () => {
    if (!ctx || !on || !master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = 1320;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.1);
  };

  /** ~20 Hz: follow the film */
  const follow = () => {
    if (!ctx || !on || !filter || !whoosh || !whooshBand) return;
    const t = ctx.currentTime;
    const flight = Math.min(1, Math.max(0, stageBus.trail));
    const warp = Math.min(1, Math.max(0, stageBus.warp));
    filter.frequency.setTargetAtTime(380 + 1500 * flight * flight + 500 * warp, t, 0.25);
    whoosh.gain.setTargetAtTime(0.012 + 0.3 * warp * warp, t, 0.12);
    whooshBand.frequency.setTargetAtTime(420 + 2400 * warp, t, 0.12);
    if (chapter === 2) {
      const plate = Math.round(stageBus.plate);
      if (lastPlate >= 0 && plate !== lastPlate) tick();
      lastPlate = plate;
    } else lastPlate = -1;
  };

  const onVisibility = () => {
    if (!ctx || !on) return;
    if (document.visibilityState === "hidden") void ctx.suspend();
    else void ctx.resume();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const setOn = (next: boolean) => {
    if (next === on) return;
    on = next;
    if (on) {
      if (!ctx) build();
      const c = ctx as AudioContext;
      void c.resume();
      (master as GainNode).gain.setTargetAtTime(MASTER, c.currentTime, 0.7);
      retune();
      timer = window.setInterval(follow, 50);
    } else if (ctx && master) {
      window.clearInterval(timer);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      const c = ctx;
      window.setTimeout(() => {
        if (!on) void c.suspend();
      }, 700);
    }
    window.dispatchEvent(new CustomEvent(SOUND_STATE_EVENT, { detail: { on } }));
  };

  return {
    toggle: () => setOn(!on),
    isOn: () => on,
    dispose: () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      offPulse?.();
      offChapters?.();
      if (on) window.dispatchEvent(new CustomEvent(SOUND_STATE_EVENT, { detail: { on: false } }));
      on = false;
      void ctx?.close();
      ctx = null;
    },
  };
}

export default function Score() {
  useEffect(() => {
    let engine: Engine | null = null;
    const toggle = () => {
      // created inside the gesture that asks for it
      if (!engine) engine = createEngine();
      engine?.toggle();
    };
    window.addEventListener(SOUND_EVENT, toggle);
    return () => {
      window.removeEventListener(SOUND_EVENT, toggle);
      engine?.dispose();
    };
  }, []);
  return null;
}

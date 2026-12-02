/**
 * Chapter tracker: ONE whole-page ScrollTrigger shared by the HUD and
 * MathDrift. It reports
 *   - progress  (0..1 through <main>)            every scroll update
 *   - active    (index into HUD_SECTIONS)        only when it changes
 *   - layout    (each section's start, 0..1)     after every refresh
 *
 * The trigger uses refreshPriority -100 so it is measured AFTER every other
 * trigger (pins included): section starts then include all pin spacing.
 *
 * IMPORTANT: subscribe from a plain useEffect, never synchronously inside a
 * gsap.context / useGSAP callback, or that context would capture (and later
 * kill) the shared trigger. Ref-counted: created by the first subscriber,
 * killed with the last.
 */
import { ScrollTrigger } from "@/lib/gsap";
import { HUD_SECTIONS } from "./sections";

export type ChapterHandlers = {
  /** previous = -1 on the initial call (render without animation) */
  onActive?: (index: number, previous: number) => void;
  onProgress?: (progress: number) => void;
  onLayout?: (starts: readonly number[]) => void;
};

const COUNT = HUD_SECTIONS.length;

const state = {
  active: 0,
  progress: 0,
  /** document y of each section top (NaN when the section is missing) */
  tops: new Array<number>(COUNT).fill(Number.NaN),
  /** normalized start of each section along the page (rail tick positions) */
  starts: HUD_SECTIONS.map((_, i) => i / (COUNT - 1)),
};

const subscribers = new Set<ChapterHandlers>();
let trigger: ScrollTrigger | null = null;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Document-space top of a section, robust to the section itself being pinned. */
export function documentTop(el: HTMLElement): number {
  const parent = el.parentElement;
  const box = parent && parent.classList.contains("pin-spacer") ? parent : el;
  return box.getBoundingClientRect().top + window.scrollY;
}

function evaluate(scroll: number, progress: number) {
  state.progress = progress;
  subscribers.forEach((s) => s.onProgress?.(progress));

  // The active section is the one under the middle of the viewport.
  const probe = scroll + window.innerHeight * 0.5;
  let next = 0;
  for (let i = 0; i < COUNT; i++) {
    const top = state.tops[i];
    if (Number.isFinite(top) && top <= probe) next = i;
  }
  if (next !== state.active) {
    const previous = state.active;
    state.active = next;
    subscribers.forEach((s) => s.onActive?.(next, previous));
  }
}

function measure() {
  const st = trigger;
  if (!st) return;
  const range = Math.max(1, st.end - st.start);
  for (let i = 0; i < COUNT; i++) {
    const el = document.getElementById(HUD_SECTIONS[i].id);
    const top = el ? documentTop(el) : Number.NaN;
    state.tops[i] = top;
    state.starts[i] = Number.isFinite(top) ? clamp01((top - st.start) / range) : Number.NaN;
  }
  // The opening is the page's origin, whatever happens.
  if (!Number.isFinite(state.tops[0])) state.tops[0] = 0;
  state.starts[0] = 0;
  subscribers.forEach((s) => s.onLayout?.(state.starts));
  evaluate(st.scroll(), st.progress);
}

function ensureTrigger() {
  if (trigger) return;
  const main = document.getElementById("main");
  if (!main) return;
  trigger = ScrollTrigger.create({
    trigger: main,
    start: "top top",
    end: "bottom bottom",
    refreshPriority: -100,
    onUpdate: (self) => evaluate(self.scroll(), self.progress),
  });
  ScrollTrigger.addEventListener("refresh", measure);
  measure();
}

function teardown() {
  ScrollTrigger.removeEventListener("refresh", measure);
  trigger?.kill();
  trigger = null;
  state.active = 0;
  state.progress = 0;
}

export function subscribeChapters(handlers: ChapterHandlers): () => void {
  subscribers.add(handlers);
  ensureTrigger();
  handlers.onLayout?.(state.starts);
  handlers.onActive?.(state.active, -1);
  handlers.onProgress?.(state.progress);
  return () => {
    subscribers.delete(handlers);
    if (subscribers.size === 0) teardown();
  };
}

/** Read-only snapshot (cached tops are used to scroll to a chapter). */
export function chapterSnapshot(): { readonly active: number; readonly tops: readonly number[] } {
  return state;
}

/**
 * Shared imperative drivers for the device panes. Desktop calls them from a
 * scrubbed timeline, mobile from short time-based entrances. Each takes plain
 * numbers (progress values) and writes through a caching Writer, so calling
 * them every frame is cheap and never reads layout.
 */
import { BFS_INDENT, BFS_LINES, CODE_LH, SIM_CMD, SIM_PATHS } from "./code";
import { clamp01, r3, u, type Writer } from "./kit";

const pick = (root: ParentNode, n: string) => root.querySelector<HTMLElement>(`[data-evo="${n}"]`);
const pickAll = (root: ParentNode, n: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-evo="${n}"]`));

/* ------------------------------ CRT ------------------------------ */

export type CrtEls = {
  lines: readonly string[];
  text: (HTMLElement | null)[];
  caret: (HTMLElement | null)[];
  lastInput: number;
};

export function crtEls(root: ParentNode, lines: readonly string[]): CrtEls {
  return {
    lines,
    text: lines.map((_, i) => pick(root, `crt-text-${i}`)),
    caret: lines.map((_, i) => pick(root, `crt-caret-${i}`)),
    lastInput: lines.reduce((acc, l, i) => (l.startsWith(">") ? i : acc), -1),
  };
}

/**
 * typed[i] = characters revealed on line i. Lines starting with ">" are typed
 * input; the caret sits on the input line being typed (or awaiting output).
 */
export function applyCrt(W: Writer, els: CrtEls, typed: (i: number) => number) {
  let firstOpen = -1;
  els.lines.forEach((line, i) => {
    const n = Math.min(line.length, Math.max(0, Math.floor(typed(i) + 1e-6)));
    W.text(els.text[i], line.slice(0, n));
    if (firstOpen < 0 && n < line.length) firstOpen = i;
  });
  let caretLine = els.lastInput;
  if (firstOpen >= 0) {
    caretLine = -1;
    for (let j = firstOpen; j >= 0; j--) {
      if (els.lines[j].startsWith(">")) {
        caretLine = j;
        break;
      }
    }
  }
  // visibility, not opacity: the caret's blink animation owns its opacity
  els.caret.forEach((c, i) => W.set(c, "visibility", i === caretLine ? "visible" : "hidden"));
}

/** Typing schedule shared by both variants: [line, start, duration][] in seconds. */
export function crtSchedule(lines: readonly string[], start = 0, perChar = 0.045) {
  const out: { i: number; at: number; d: number; len: number }[] = [];
  let at = start;
  lines.forEach((line, i) => {
    if (line.startsWith(">")) {
      const d = Math.max(0.3, line.length * perChar);
      out.push({ i, at, d, len: line.length });
      at += d + 0.14;
    } else {
      at += 0.05;
      out.push({ i, at, d: 0.03, len: line.length });
      at += 0.22;
    }
  });
  return { steps: out, end: at };
}

/* ----------------------------- editor ----------------------------- */

export type EditorEls = {
  ln: HTMLElement[];
  cl: HTMLElement[];
  hl: HTMLElement | null;
  caret: HTMLElement | null;
  t1: HTMLElement | null;
  t2: HTMLElement | null;
  pos: HTMLElement | null;
};

export function editorEls(root: ParentNode): EditorEls {
  return {
    ln: pickAll(root, "ed-ln"),
    cl: pickAll(root, "ed-cl"),
    hl: pick(root, "ed-hl"),
    caret: pick(root, "ed-caret"),
    t1: pick(root, "ed-t1"),
    t2: pick(root, "ed-t2"),
    pos: pick(root, "ed-pos"),
  };
}

/** code ∈ [0, lines]: whole part = lines written, fraction = progress on the next. test ∈ [0, 2]. */
export function applyEditor(W: Writer, els: EditorEls, codeIn: number, test: number) {
  const nL = BFS_LINES.length;
  const code = Math.max(0, Math.min(codeIn, nL));
  const done = Math.floor(code);
  const typing = code < nL;
  const row = Math.min(done, nL - 1);
  const colAt = (i: number, frac: number) => BFS_INDENT[i] + Math.floor(frac * (BFS_LINES[i].length - BFS_INDENT[i]));
  els.cl.forEach((node, i) => {
    let clip = "inset(0 100% 0 0)";
    if (i < done) clip = "inset(0 0 0 0)";
    else if (i === done && typing) clip = `inset(0 calc(100% - ${colAt(i, code - i)}ch) 0 0)`;
    W.set(node, "clip-path", clip);
  });
  els.ln.forEach((node, i) => W.set(node, "opacity", i <= row ? "1" : "0"));
  const col = typing ? colAt(row, code - row) : BFS_LINES[nL - 1].length;
  W.set(els.caret, "transform", `translate(${col}ch, ${u(CODE_LH * row)})`);
  W.set(els.hl, "transform", `translateY(${u(CODE_LH * row)})`);
  W.text(els.pos, `Ln ${row + 1}, Col ${col + 1}`);
  W.set(els.t1, "opacity", `${r3(clamp01(test))}`);
  W.set(els.t2, "opacity", `${r3(clamp01(test - 1))}`);
}

/* ---------------------------- wireframe ---------------------------- */

export function wireframeEls(root: ParentNode) {
  return pickAll(root, "wf");
}

/** wf ∈ [0, blocks]: blocks assemble in DOM order. */
export function applyWireframe(W: Writer, blocks: HTMLElement[], wf: number) {
  blocks.forEach((b, i) => {
    const p = clamp01(wf - i);
    W.set(b, "opacity", `${r3(p)}`);
    W.set(b, "transform", p >= 1 ? "none" : `translateY(${u((1 - p) * 9)})`);
  });
}

/* ----------------------------- terminal ----------------------------- */

export type TermEls = Record<
  "cmd" | "c1" | "l2" | "l3" | "fill" | "count" | "l4" | "l5" | "run" | "exit",
  HTMLElement | null
>;

export function termEls(root: ParentNode): TermEls {
  return {
    cmd: pick(root, "tm-cmd"),
    c1: pick(root, "tm-c1"),
    l2: pick(root, "tm-l2"),
    l3: pick(root, "tm-l3"),
    fill: pick(root, "tm-fill"),
    count: pick(root, "tm-count"),
    l4: pick(root, "tm-l4"),
    l5: pick(root, "tm-l5"),
    run: pick(root, "tm-run"),
    exit: pick(root, "tm-exit"),
  };
}

/** cmd 0..1 typed, started 0/1, sim 0..1, done 0/1. */
export function applyTerminal(W: Writer, els: TermEls, s: { cmd: number; started: number; sim: number; done: number }) {
  W.text(els.cmd, SIM_CMD.slice(0, Math.round(clamp01(s.cmd) * SIM_CMD.length)));
  W.set(els.c1, "visibility", s.started < 1 ? "visible" : "hidden");
  W.set(els.l2, "opacity", `${r3(clamp01(s.started))}`);
  W.set(els.l3, "opacity", `${r3(clamp01(s.started))}`);
  W.set(els.fill, "transform", `scaleX(${r3(clamp01(s.sim))})`);
  W.text(els.count, `${Math.round(clamp01(s.sim) * SIM_PATHS)}/${SIM_PATHS}`);
  W.set(els.l4, "opacity", `${r3(clamp01(s.done))}`);
  W.set(els.l5, "opacity", `${r3(clamp01(s.done))}`);
  W.set(els.run, "opacity", s.started >= 1 && s.done < 1 ? "1" : "0");
  W.set(els.exit, "opacity", s.done >= 1 ? "1" : "0");
}

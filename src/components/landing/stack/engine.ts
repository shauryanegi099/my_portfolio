/**
 * FIG. 2 engine: everything that moves in the skill graph, imperatively.
 *
 * React renders the static SVG skeleton (one <g role="button"> per skill,
 * one <line> per edge, the readout shell). This module:
 *   - computes the layout in idle-time slices (layout.ts is a generator), so
 *     the ~20ms of force + lattice work never lands as one long task;
 *   - positions the skeleton, and while anything moves writes attributes on
 *     the shared gsap.ticker (no React state, ever);
 *   - boots the figure as a breadth-first search from the hub when it scrolls
 *     into view, then settles to stillness;
 *   - runs real BFS traversals on click / Enter / Space (levels ~280ms apart,
 *     tree edges drawn with DrawSVG, depth tags, a live mono readout, the
 *     list's depth column via the bus);
 *   - hover / focus neighbourhoods (cross-highlighted with the list), drag
 *     with a reheated simulation that snaps back onto the lattice, spatial
 *     arrow-key navigation, signal packets routed node to node along edges.
 *
 * Reduced motion: no boot, no packets, no drag; a search lands in its final,
 * fully labelled state at once.
 */
import { gsap, ScrollTrigger } from "@/lib/gsap";
import {
  labelAnchor,
  labelRect,
  layoutTask,
  createLayout,
  mulberry32,
  NODE_R,
  type GraphLayout,
  type LayoutBox,
  type LayoutInput,
  type Point,
} from "./layout";
import { bfs, CATEGORY, E, EDGES, HUB, INCIDENT, N, NEIGHBOURS, NODES, TRACE_CHARS, type BfsResult } from "./model";
import type { Depths, Highlight, StackBus } from "./bus";

/* ---------------- geometry ---------------- */

export type Geometry = {
  w: number;
  h: number;
  /** phone-sized figure: tighter layout, 10px labels, touch-first */
  phone: boolean;
  /** short labels (the list beside / below carries the full names) */
  compact: boolean;
  fontSize: number;
  pitch: number;
  pad: LayoutBox["pad"];
};

export function geometryFor(w: number, h: number): Geometry {
  const phone = w < 600;
  return {
    w,
    h,
    phone,
    compact: w < 840,
    fontSize: phone ? 10 : 11,
    pitch: phone ? 18 : 24,
    pad: phone ? { t: 44, r: 14, b: 16, l: 14 } : { t: 52, r: 24, b: 24, l: 24 },
  };
}

export const labelText = (i: number, g: Geometry) => (g.compact ? NODES[i].short : NODES[i].label);

/** Geist Mono advances exactly 0.6em. */
const MONO_ADVANCE = 0.6;

/* ---------------- timing ---------------- */

const LEVEL = 0.28; // s between BFS levels (user runs)
const DRAW = 0.26; // tree edge draw
const BOOT_LEVEL = 0.34; // the entrance is a touch slower
const BOOT_DRAW = 0.3;
/** edges stop short of the glyphs, like connectors on a schematic */
const TRIM = 7;

export type SkillGraphEngine = {
  /** call after React rendered the SVG for this geometry */
  setGeometry: (g: Geometry) => void;
  destroy: () => void;
};

type Run = { res: BfsResult; shown: number; user: boolean; done: boolean; tl: gsap.core.Timeline | null };

type Dot = { k: number; from: number; p: number; v: number };

const TAG_CANDIDATES: [number, number, "start" | "end" | "middle"][] = [
  [-8, -9, "end"],
  [8, -9, "start"],
  [-8, 10, "end"],
  [8, 10, "start"],
  [-10, 0, "end"],
  [10, 0, "start"],
  [0, -12, "middle"],
  [0, 13, "middle"],
];

const fmt = (v: number) => String(Math.round(v * 10) / 10);

type Deadline = { timeRemaining: () => number };

export function createSkillGraphEngine(root: HTMLElement, bus: StackBus): SkillGraphEngine {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const canDrag = fine && !reduced;

  /* ---------- DOM (re-queried on every geometry: React may re-render) ---------- */
  let svg: SVGSVGElement | null = null;
  let nodeEls: SVGGElement[] = [];
  let gwEls: SVGGElement[] = [];
  let labelEls: SVGTextElement[] = [];
  let chipEls: SVGRectElement[] = [];
  let tagEls: SVGTextElement[] = [];
  let hitEls: SVGRectElement[] = [];
  let pingEls: SVGRectElement[] = [];
  let edgeEls: SVGLineElement[] = [];
  let treeEls: SVGLineElement[] = [];
  let dotEls: SVGCircleElement[] = [];
  const callEl = root.querySelector<HTMLElement>("[data-sg-call]");
  const statsEl = root.querySelector<HTMLElement>("[data-sg-stats]");
  const traceEl = root.querySelector<HTMLElement>("[data-sg-trace]");
  const liveEl = root.querySelector<HTMLElement>("[data-sg-live]");
  const alphaEl = root.querySelector<HTMLElement>("[data-sg-alpha]");

  /* ---------- state ---------- */
  let geo: Geometry | null = null;
  let layout: GraphLayout | null = null;
  let task: Generator<undefined, GraphLayout, undefined> | null = null;
  let taskHandle = 0;
  const px = new Float64Array(N);
  const py = new Float64Array(N);

  let hl: Highlight = bus.highlight();
  let focusI = -1;
  const hotN = new Uint8Array(N);
  const hotE = new Uint8Array(E);

  let run: Run | null = null;
  let logRes: BfsResult | null = null;
  /** BFS-tree parent end of each edge in the current run (-1: not a tree edge) */
  const treeFrom = new Int16Array(E).fill(-1);
  let booted = false;
  let bootWanted = false;
  let bootTl: gsap.core.Timeline | null = null;

  let press: { i: number; id: number; x0: number; y0: number; ox: number; oy: number; active: boolean } | null = null;
  let dragI = -1;
  /** the node a search was just launched from: its hover is ignored until the pointer leaves it */
  let quietI = -1;
  let suppressClickUntil = 0;
  let simActive = false;
  let settleTween: gsap.core.Tween | null = null;

  let inView = false;
  let ticking = false;
  let lastAlpha = "";

  const rnd = mulberry32(0x0d075);
  const dots: Dot[] = [];

  /* ---------- helpers ---------- */
  const nodeFrom = (t: EventTarget | null) => {
    const el = t instanceof Element ? t.closest<SVGGElement>("[data-sg-node]") : null;
    if (!el || !root.contains(el)) return -1;
    return Number(el.getAttribute("data-sg-node"));
  };

  const trimmed = (a: number, b: number) => {
    const dx = px[b] - px[a];
    const dy = py[b] - py[a];
    const len = Math.hypot(dx, dy);
    if (len < TRIM * 2 + 2) return { x1: px[a], y1: py[a], x2: px[a], y2: py[a], len: 0 };
    const ux = dx / len;
    const uy = dy / len;
    return { x1: px[a] + ux * TRIM, y1: py[a] + uy * TRIM, x2: px[b] - ux * TRIM, y2: py[b] - uy * TRIM, len: len - TRIM * 2 };
  };

  const setLine = (el: SVGLineElement | undefined, a: number, b: number) => {
    if (!el) return;
    const s = trimmed(a, b);
    el.setAttribute("x1", fmt(s.x1));
    el.setAttribute("y1", fmt(s.y1));
    el.setAttribute("x2", fmt(s.x2));
    el.setAttribute("y2", fmt(s.y2));
  };

  /* ---------- binding ---------- */
  const bind = () => {
    svg = root.querySelector<SVGSVGElement>("[data-sg-svg]");
    const byIndex = <T extends Element>(sel: string, attr: string) => {
      const out: T[] = [];
      root.querySelectorAll<T>(sel).forEach((el) => {
        out[Number(el.getAttribute(attr))] = el;
      });
      return out;
    };
    nodeEls = byIndex<SVGGElement>("[data-sg-node]", "data-sg-node");
    gwEls = nodeEls.map((n) => n.querySelector<SVGGElement>("[data-sg-gw]")!);
    labelEls = nodeEls.map((n) => n.querySelector<SVGTextElement>("[data-sg-label]")!);
    chipEls = nodeEls.map((n) => n.querySelector<SVGRectElement>("[data-sg-chip]")!);
    tagEls = nodeEls.map((n) => n.querySelector<SVGTextElement>("[data-sg-tag]")!);
    hitEls = nodeEls.map((n) => n.querySelector<SVGRectElement>("[data-sg-hit]")!);
    pingEls = nodeEls.map((n) => n.querySelector<SVGRectElement>("[data-sg-ping]")!);
    edgeEls = byIndex<SVGLineElement>("[data-sg-edge]", "data-sg-edge");
    treeEls = byIndex<SVGLineElement>("[data-sg-tree]", "data-sg-tree");
    dotEls = Array.from(root.querySelectorAll<SVGCircleElement>("[data-sg-dot]"));
    // the global cursor's "drag" disc would hide the node being inspected, so
    // nodes get the ring; "drag" is shown only while a drag is in progress
    nodeEls.forEach((el) => el.setAttribute("data-cursor", "link"));
    svg?.setAttribute("data-cursor", "crosshair");
    if (!booted && !reduced) {
      // parked until the entrance plays
      gsap.set(nodeEls, { autoAlpha: 0 });
      gsap.set(edgeEls, { opacity: 0 });
    }
    applyHighlight(hl);
  };

  /* ---------- layout ---------- */
  const inputFor = (g: Geometry): LayoutInput => ({
    ids: NODES.map((n) => n.id),
    groups: NODES.map((n) => n.group),
    labelW: NODES.map((n) => labelText(n.i, g).length * MONO_ADVANCE * g.fontSize),
    edges: EDGES,
  });
  const boxFor = (g: Geometry): LayoutBox => ({ w: g.w, h: g.h, pad: g.pad, compact: g.phone, pitch: g.pitch });

  const idle = (cb: (d: Deadline) => void): number => {
    if (typeof window.requestIdleCallback === "function") return window.requestIdleCallback(cb, { timeout: 160 });
    return window.setTimeout(() => {
      const t0 = performance.now();
      cb({ timeRemaining: () => Math.max(0, 8 - (performance.now() - t0)) });
    }, 16);
  };
  const cancelIdle = (h: number) => {
    if (!h) return;
    if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(h);
    else window.clearTimeout(h);
  };

  const startLayoutAsync = (g: Geometry) => {
    cancelIdle(taskHandle);
    task = layoutTask(inputFor(g), boxFor(g));
    const pump = (d: Deadline) => {
      taskHandle = 0;
      if (!task) return;
      do {
        const r = task.next();
        if (r.done) {
          task = null;
          adopt(r.value);
          return;
        }
      } while (d.timeRemaining() > 4);
      taskHandle = idle(pump);
    };
    taskHandle = idle(pump);
  };

  const adopt = (l: GraphLayout) => {
    layout = l;
    simActive = false;
    syncPositions();
    placeAllLabels();
    writeGraph();
    sizeTrace();
    root.setAttribute("data-ready", "");
    if (reduced && !booted) {
      booted = true;
      logRes = bfs(HUB);
      renderReadout();
    } else if (bootWanted && !booted) {
      boot();
    }
    syncTicker();
  };

  const syncPositions = () => {
    if (!layout) return;
    for (let i = 0; i < N; i++) {
      px[i] = layout.nodes[i].x;
      py[i] = layout.nodes[i].y;
    }
  };

  const writeGraph = () => {
    if (!layout) return;
    for (let i = 0; i < N; i++) nodeEls[i]?.setAttribute("transform", `translate(${fmt(px[i])} ${fmt(py[i])})`);
    for (let k = 0; k < E; k++) {
      const [a, b] = EDGES[k];
      setLine(edgeEls[k], a, b);
      const from = treeFrom[k];
      if (from >= 0) setLine(treeEls[k], from, from === a ? b : a);
    }
  };

  /** label, depth tag and hit area for node i, from its current side */
  const placeLabel = (i: number) => {
    if (!layout || !geo) return;
    const n = layout.nodes[i];
    const a = labelAnchor(n.side, n.lw);
    const lab = labelEls[i];
    if (lab) {
      lab.setAttribute("x", fmt(a.x));
      lab.setAttribute("y", fmt(a.y));
      lab.setAttribute("text-anchor", a.anchor);
    }
    // an opaque chip behind the text: edges pass under labels, never through them
    const chip = chipEls[i];
    if (chip) {
      const lr = labelRect(0, 0, n.lw, n.side);
      chip.setAttribute("x", fmt(lr.l - 2));
      chip.setAttribute("y", fmt(lr.t + 1));
      chip.setAttribute("width", fmt(lr.r - lr.l + 4));
      chip.setAttribute("height", fmt(lr.b - lr.t - 2));
    }
    // hit area: glyph ∪ label, padded; touch gets a taller target
    const hit = hitEls[i];
    if (hit) {
      const lr = labelRect(0, 0, n.lw, n.side);
      const l = Math.min(-NODE_R, lr.l) - 5;
      const r = Math.max(NODE_R, lr.r) + 5;
      let t = Math.min(-NODE_R, lr.t) - 4;
      let b = Math.max(NODE_R, lr.b) + 4;
      const minH = geo.phone ? 34 : 24;
      if (b - t < minH) {
        const c = (t + b) / 2;
        t = c - minH / 2;
        b = c + minH / 2;
      }
      hit.setAttribute("x", fmt(l));
      hit.setAttribute("y", fmt(t));
      hit.setAttribute("width", fmt(r - l));
      hit.setAttribute("height", fmt(b - t));
    }
    // depth tag: the free corner nearest the glyph (not on the label, not on an edge)
    const tag = tagEls[i];
    if (tag) {
      const own = labelRect(0, 0, n.lw, n.side);
      let best = TAG_CANDIDATES[0];
      let bestCost = Infinity;
      TAG_CANDIDATES.forEach((c, ci) => {
        const [tx, ty, anchor] = c;
        const w = 7;
        const l = anchor === "end" ? tx - w : anchor === "middle" ? tx - w / 2 : tx;
        const rect = { l, r: l + w, t: ty - 5, b: ty + 5 };
        let cost = ci * 0.5;
        // keep clear of the node's own label (with air, so "algorithms0" never happens)
        const ox = Math.min(rect.r, own.r + 5) - Math.max(rect.l, own.l - 5);
        const oy = Math.min(rect.b, own.b + 2) - Math.max(rect.t, own.t - 2);
        if (ox > 0 && oy > 0) cost += 100;
        // and of other labels
        for (let j = 0; j < N; j++) {
          if (j === i || !layout) continue;
          const m = layout.nodes[j];
          const o = labelRect(px[j] - px[i], py[j] - py[i], m.lw, m.side);
          const qx = Math.min(rect.r, o.r) - Math.max(rect.l, o.l);
          const qy = Math.min(rect.b, o.b) - Math.max(rect.t, o.t);
          if (qx > 0 && qy > 0) cost += 60;
        }
        const ang = Math.atan2(ty, tx);
        for (const j of NEIGHBOURS[i]) {
          const ea = Math.atan2(py[j] - py[i], px[j] - px[i]);
          let d = Math.abs(ang - ea);
          if (d > Math.PI) d = 2 * Math.PI - d;
          if (d < 0.6) cost += 40 * (1 - d / 0.6);
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = c;
        }
      });
      tag.setAttribute("x", String(best[0]));
      tag.setAttribute("y", String(best[1]));
      tag.setAttribute("text-anchor", best[2]);
    }
  };
  const placeAllLabels = () => {
    for (let i = 0; i < N; i++) placeLabel(i);
  };

  /* ---------- readout ---------- */
  const span = (text: string, cls: string) => {
    const s = document.createElement("span");
    s.className = cls;
    s.textContent = text;
    return s;
  };
  const NBSP = "\u00a0";

  const renderReadout = () => {
    if (!callEl || !statsEl || !traceEl) return;
    const r = run;
    if (r || (!hl && logRes)) {
      const res = r ? r.res : logRes!;
      const shown = r ? r.shown : res.levels.length;
      const log = !r;
      const done = r ? r.done : true;
      const visited = res.levels.slice(0, shown).reduce((s, l) => s + l.length, 0);
      callEl.textContent = `bfs("${NODES[res.src].token}")`;
      callEl.className = log ? "text-mute" : "text-paper";
      statsEl.textContent = `depth ${Math.max(0, shown - 1)} · visited ${visited}/${N}`;
      statsEl.className = log ? "text-dim" : done ? "text-fog" : "text-violet-hi";
      const parts: HTMLSpanElement[] = [];
      for (let L = 0; L < shown; L++) {
        if (L > 0) parts.push(span(`${NBSP}→ `, "text-dim"));
        const current = !done && L === shown - 1;
        const cls = log ? "text-mute" : current ? "text-violet-hi" : "text-fog";
        parts.push(span(res.levels[L].map((v) => NODES[v].token).join(`${NBSP}· `), cls));
      }
      traceEl.replaceChildren(...parts);
      return;
    }
    if (hl?.kind === "node") {
      const n = NODES[hl.i];
      callEl.textContent = `adj("${n.token}")`;
      callEl.className = "text-paper";
      statsEl.textContent = `degree ${NEIGHBOURS[hl.i].length}`;
      statsEl.className = "text-fog";
      traceEl.replaceChildren(span(NEIGHBOURS[hl.i].map((j) => NODES[j].token).join(`${NBSP}· `), "text-fog"));
      return;
    }
    if (hl?.kind === "cat") {
      const c = CATEGORY.get(hl.cat)!;
      callEl.textContent = `subgraph("${c.code.toLowerCase()}")`;
      callEl.className = "text-paper";
      statsEl.textContent = `${c.nodes.length} vertices · ${c.internal.length} edges`;
      statsEl.className = "text-fog";
      traceEl.replaceChildren(span(c.nodes.map((j) => NODES[j].token).join(`${NBSP}· `), "text-fog"));
      return;
    }
    callEl.textContent = "bfs(·)";
    callEl.className = "text-mute";
    statsEl.textContent = "idle";
    statsEl.className = "text-dim";
    traceEl.replaceChildren(span("select a source vertex", "text-dim"));
  };

  /**
   * Reserve exactly the lines the longest traversal needs, so the figure never
   * jumps while a search prints. Monospace makes this exact: simulate the
   * greedy wrap for every possible source (tokens carry their separator via a
   * no-break space, so lines only break after "·" / "→").
   */
  const sizeTrace = () => {
    if (!traceEl) return;
    const w = traceEl.clientWidth;
    if (!w) return;
    const cs = getComputedStyle(traceEl);
    const fs = parseFloat(cs.fontSize) || 12;
    const lh = parseFloat(cs.lineHeight) || fs * 1.5;
    const cols = Math.max(12, Math.floor(w / (fs * MONO_ADVANCE)));
    let worst = Math.ceil(TRACE_CHARS / cols);
    for (let s = 0; s < N; s++) {
      const order = bfs(s).order;
      let lines = 1;
      let col = 0;
      order.forEach((v, k) => {
        const unit = NODES[v].token.length + (k === order.length - 1 ? 0 : 2);
        if (col > 0 && col + 1 + unit > cols) {
          lines++;
          col = unit;
        } else {
          col += (col > 0 ? 1 : 0) + unit;
        }
      });
      worst = Math.max(worst, lines);
    }
    traceEl.style.minHeight = `${worst * lh}px`;
  };

  /* ---------- highlight ---------- */
  function applyHighlight(h: Highlight) {
    hl = h;
    hotN.fill(0);
    hotE.fill(0);
    let focal = -1;
    if (h?.kind === "node") {
      focal = h.i;
      hotN[h.i] = 1;
      for (const j of NEIGHBOURS[h.i]) hotN[j] = 1;
      for (const k of INCIDENT[h.i]) hotE[k] = 1;
    } else if (h?.kind === "cat") {
      const c = CATEGORY.get(h.cat);
      c?.nodes.forEach((i) => (hotN[i] = 1));
      c?.internal.forEach((k) => (hotE[k] = 1));
    }
    root.toggleAttribute("data-dim", !!h);
    nodeEls.forEach((el, i) => {
      el?.toggleAttribute("data-hot", !!hotN[i]);
      el?.toggleAttribute("data-focal", i === focal);
    });
    edgeEls.forEach((el, k) => el?.toggleAttribute("data-hot", !!hotE[k]));
    treeEls.forEach((el, k) => el?.toggleAttribute("data-hot", !!hotE[k]));
    renderReadout();
  }

  /* ---------- runs ---------- */
  const depthsUpTo = (res: BfsResult, L: number): Depths => res.depth.map((d) => (d >= 0 && d <= L ? d : -1));

  const clearDash = (els: SVGLineElement[]) =>
    els.forEach((el) => {
      el.style.strokeDasharray = "";
      el.style.strokeDashoffset = "";
    });

  const clearRunVisuals = (fade: boolean) => {
    run?.tl?.kill();
    nodeEls.forEach((el) => {
      el?.removeAttribute("data-v");
      el?.removeAttribute("data-src");
    });
    tagEls.forEach((el) => {
      if (el) el.textContent = "";
    });
    edgeEls.forEach((el) => el?.removeAttribute("data-x"));
    gsap.killTweensOf(treeEls);
    gsap.killTweensOf(pingEls);
    gsap.set(pingEls, { opacity: 0 });
    const used = treeEls.filter((_, k) => treeFrom[k] >= 0);
    if (fade && !reduced && used.length) {
      gsap.to(used, { autoAlpha: 0, duration: 0.3, ease: "power1.out", onComplete: () => clearDash(used) });
    } else {
      gsap.set(treeEls, { autoAlpha: 0 });
      clearDash(treeEls);
    }
    treeFrom.fill(-1);
  };

  const visitLevel = (r: Run, L: number) => {
    if (run !== r) return;
    for (const v of r.res.levels[L]) {
      nodeEls[v]?.setAttribute("data-v", "");
      if (tagEls[v]) tagEls[v].textContent = String(L);
    }
    r.shown = L + 1;
    bus.setDepths(depthsUpTo(r.res, L));
    renderReadout();
  };

  const complete = (r: Run) => {
    if (run !== r) return;
    r.done = true;
    if (r.user) {
      // the edges BFS did not need are drawn as dashed cross edges
      edgeEls.forEach((el, k) => el?.toggleAttribute("data-x", treeFrom[k] < 0));
      if (liveEl) {
        const depth = r.res.levels.length - 1;
        liveEl.textContent =
          `Breadth-first search from ${NODES[r.res.src].label}: ${r.res.order.length} of ${N} skills reached ` +
          `in ${depth} level${depth === 1 ? "" : "s"}. Order: ${r.res.order.map((v) => NODES[v].label).join(", ")}.`;
      }
    }
    renderReadout();
  };

  const prepareTree = (res: BfsResult) => {
    for (const v of res.order) if (res.via[v] >= 0) treeFrom[res.via[v]] = res.parent[v];
    writeGraph();
  };

  const startRun = (src: number, fromPointer: boolean) => {
    if (!layout) return;
    if (bootTl) finishBoot();
    // the pointer (or focus) is still on the source: drop its neighbourhood dim
    // so the wave the user just launched is seen across the whole graph
    quietI = fromPointer ? src : -1;
    bus.setHighlight(null);
    clearRunVisuals(false);
    const res = bfs(src);
    const r: Run = { res, shown: 0, user: true, done: false, tl: null };
    run = r;
    logRes = null;
    prepareTree(res);
    nodeEls[src]?.setAttribute("data-src", "");
    if (reduced) {
      res.levels.forEach((_, L) => visitLevel(r, L));
      gsap.set(
        treeEls.filter((_, k) => treeFrom[k] >= 0),
        { autoAlpha: 1 },
      );
      complete(r);
      return;
    }
    const tl = gsap.timeline();
    r.tl = tl;
    res.levels.forEach((lvl, L) => {
      const t = L * LEVEL;
      if (L > 0) {
        lvl.forEach((v) => {
          tl.fromTo(
            treeEls[res.via[v]],
            { drawSVG: "0% 0%", autoAlpha: 1 },
            { drawSVG: "0% 100% live", duration: DRAW, ease: "power1.inOut", immediateRender: false },
            t - DRAW,
          );
        });
      }
      tl.call(visitLevel, [r, L], t);
      tl.fromTo(
        lvl.map((v) => pingEls[v]),
        { scale: 0.6, opacity: 0.85 },
        { scale: 2.6, opacity: 0, duration: 0.9, ease: "power2.out", transformOrigin: "50% 50%", immediateRender: false },
        t,
      );
    });
    tl.call(complete, [r], (res.levels.length - 1) * LEVEL + 0.32);
  };

  const reset = () => {
    if (!run && !logRes) return;
    if (bootTl) finishBoot();
    clearRunVisuals(true);
    run = null;
    logRes = null;
    bus.setDepths(null);
    if (liveEl) liveEl.textContent = "Search cleared.";
    renderReadout();
  };

  /* ---------- boot: the figure discovers itself, breadth first ---------- */
  const settleBoot = (res: BfsResult) => {
    gsap.set(nodeEls, { clearProps: "opacity,visibility" });
    gsap.set(gwEls, { clearProps: "transform" });
    gsap.set(edgeEls, { clearProps: "opacity" });
    nodeEls.forEach((el) => {
      el?.removeAttribute("data-v");
      el?.removeAttribute("data-src");
    });
    tagEls.forEach((el) => {
      if (el) el.textContent = "";
    });
    gsap.set(treeEls, { autoAlpha: 0 });
    clearDash(treeEls);
    treeFrom.fill(-1);
    run = null;
    logRes = res;
    bus.setDepths(null);
    renderReadout();
  };

  const finishBoot = () => {
    const tl = bootTl;
    if (!tl) return;
    bootTl = null;
    tl.kill();
    settleBoot(bfs(HUB));
  };

  const boot = () => {
    if (booted || !layout) return;
    booted = true;
    const res = bfs(HUB);
    const r: Run = { res, shown: 0, user: false, done: false, tl: null };
    run = r;
    prepareTree(res);
    const tl = gsap.timeline();
    bootTl = tl;
    r.tl = tl;
    tl.call(() => nodeEls[res.src]?.setAttribute("data-src", ""), [], 0);
    res.levels.forEach((lvl, L) => {
      const t = 0.1 + L * BOOT_LEVEL;
      if (L > 0) {
        lvl.forEach((v) => {
          tl.fromTo(
            treeEls[res.via[v]],
            { drawSVG: "0% 0%", autoAlpha: 1 },
            { drawSVG: "0% 100% live", duration: BOOT_DRAW, ease: "power1.inOut", immediateRender: false },
            t - BOOT_DRAW,
          );
        });
      }
      tl.to(
        lvl.map((v) => nodeEls[v]),
        { autoAlpha: 1, duration: 0.3, ease: "power1.out" },
        t,
      )
        .fromTo(
          lvl.map((v) => gwEls[v]),
          { scale: 0 },
          { scale: 1, duration: 0.7, ease: "glide", transformOrigin: "50% 50%", immediateRender: false },
          t,
        )
        .fromTo(
          lvl.map((v) => pingEls[v]),
          { scale: 0.6, opacity: 0.85 },
          { scale: 2.6, opacity: 0, duration: 0.9, ease: "power2.out", transformOrigin: "50% 50%", immediateRender: false },
          t,
        )
        .call(visitLevel, [r, L], t);
    });
    const end = 0.1 + (res.levels.length - 1) * BOOT_LEVEL + 0.3;
    tl.call(complete, [r], end)
      // the rest of the wiring arrives, the traversal cools back to a quiet graph
      .to(edgeEls, { opacity: 1, duration: 0.9, stagger: 0.025, ease: "power1.out" }, end)
      .to(
        treeEls.filter((_, k) => treeFrom[k] >= 0),
        { autoAlpha: 0, duration: 1.1, ease: "power1.inOut" },
        end + 0.9,
      )
      .call(
        () => {
          nodeEls.forEach((el) => el?.removeAttribute("data-v"));
          tagEls.forEach((el) => {
            if (el) el.textContent = "";
          });
          bus.setDepths(null);
        },
        [],
        end + 0.9,
      )
      .call(
        () => {
          bootTl = null;
          settleBoot(res);
        },
        [],
        end + 2.1,
      );
  };

  /* ---------- drag (fine pointer, motion allowed) ---------- */
  const toLocal = (e: PointerEvent): Point => {
    const r = svg!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onCooled = () => {
    if (!layout) return;
    const l = layout;
    const from = l.nodes.map((n) => ({ x: n.x, y: n.y }));
    const to = l.snap();
    const p = { t: 0 };
    settleTween?.kill();
    settleTween = gsap.to(p, {
      t: 1,
      duration: 0.55,
      ease: "glide",
      onUpdate: () => {
        l.nodes.forEach((n, i) => {
          n.x = from[i].x + (to[i].x - from[i].x) * p.t;
          n.y = from[i].y + (to[i].y - from[i].y) * p.t;
        });
      },
      onComplete: () => {
        settleTween = null;
        l.settleAt(to);
        syncPositions();
        writeGraph();
        // labels may want another side now: cross-fade the ones that move
        const before = l.nodes.map((n) => n.side);
        l.relabel();
        l.nodes.forEach((n, i) => {
          const lab = labelEls[i];
          if (n.side === before[i] || !lab) {
            placeLabel(i);
            return;
          }
          gsap.to(lab, {
            opacity: 0,
            duration: 0.12,
            ease: "power1.in",
            onComplete: () => {
              placeLabel(i);
              gsap.to(lab, { opacity: 1, duration: 0.28, ease: "power1.out", clearProps: "opacity" });
            },
          });
        });
      },
    });
  };

  /* ---------- frame (only while something moves) ---------- */
  const frame = (_time: number, deltaMs: number) => {
    if (!layout) return;
    const dt = Math.min(deltaMs / 1000, 0.05);
    let moved = false;
    if (dragI >= 0 || layout.hot()) {
      settleTween?.kill();
      settleTween = null;
      layout.step();
      simActive = true;
      moved = true;
    } else if (simActive) {
      simActive = false;
      onCooled();
    }
    if (settleTween) moved = true;
    if (moved) {
      syncPositions();
      writeGraph();
    }
    writeAlpha();
    updateDots(dt);
  };

  const writeAlpha = () => {
    if (!alphaEl || !layout) return;
    const s = layout.hot() || dragI >= 0 ? layout.sim.alpha().toFixed(3) : "0.000";
    if (s !== lastAlpha) {
      alphaEl.textContent = s;
      lastAlpha = s;
    }
  };

  /* ---------- signal packets: routed node to node along edges ---------- */
  const seedDots = () => {
    dots.length = 0;
    for (let j = 0; j < dotEls.length; j++) {
      const k = Math.floor(rnd() * E);
      dots.push({ k, from: EDGES[k][rnd() < 0.5 ? 0 : 1], p: rnd(), v: 30 + rnd() * 24 });
    }
  };

  const updateDots = (dt: number) => {
    const on = booted && !bootTl && !reduced;
    for (let j = 0; j < dots.length; j++) {
      const el = dotEls[j];
      if (!el) continue;
      if (!on) {
        el.style.opacity = "0";
        continue;
      }
      const d = dots[j];
      let [a, b] = EDGES[d.k];
      let to = d.from === a ? b : a;
      let s = trimmed(d.from, to);
      d.p += (d.v * dt) / Math.max(s.len, 1);
      if (d.p >= 1) {
        // arrive, then route on: any other edge of this node, chosen at random
        const options = INCIDENT[to].filter((k) => k !== d.k);
        const next = options.length ? options[Math.floor(rnd() * options.length)] : d.k;
        d.from = to;
        d.k = next;
        d.p = 0;
        [a, b] = EDGES[d.k];
        to = d.from === a ? b : a;
        s = trimmed(d.from, to);
      }
      const x = s.x1 + (s.x2 - s.x1) * d.p;
      const y = s.y1 + (s.y2 - s.y1) * d.p;
      const env = Math.min(1, Math.min(d.p, 1 - d.p) / 0.14);
      const dim = hl && !hotE[d.k] ? 0.2 : 1;
      el.setAttribute("cx", fmt(x));
      el.setAttribute("cy", fmt(y));
      el.style.opacity = String(Math.round(env * dim * 0.55 * 100) / 100);
      el.toggleAttribute("data-v", !!run?.user && treeFrom[d.k] >= 0);
    }
  };

  const syncTicker = () => {
    const want = !!layout && inView && !reduced;
    if (want && !ticking) {
      gsap.ticker.add(frame);
      ticking = true;
    } else if (!want && ticking) {
      gsap.ticker.remove(frame);
      ticking = false;
    }
  };

  /* ---------- events ---------- */
  /**
   * Cursor mode while dragging. Pointer capture retargets the pointer's
   * boundary events to the <svg>, so the svg carries the mode too; a
   * synthetic pointerover makes the global cursor re-resolve immediately.
   */
  const setDragCursor = (i: number, on: boolean) => {
    if (!svg) return;
    nodeEls[i]?.setAttribute("data-cursor", on ? "drag" : "link");
    svg.setAttribute("data-cursor", on ? "drag" : "crosshair");
    svg.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
  };

  const onPointerOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || dragI >= 0) return;
    const i = nodeFrom(e.target);
    if (i < 0) return;
    if (i === quietI) return;
    quietI = -1;
    bus.setHighlight({ kind: "node", i });
  };
  const onPointerOut = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || dragI >= 0) return;
    const i = nodeFrom(e.target);
    if (i < 0) return;
    const to = nodeFrom(e.relatedTarget);
    if (to === i) return;
    if (quietI === i) quietI = -1;
    const h = bus.highlight();
    if (h?.kind === "node" && h.i === i) bus.setHighlight(to >= 0 ? { kind: "node", i: to } : null);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (!canDrag || !layout || e.button !== 0 || e.pointerType === "touch") return;
    const i = nodeFrom(e.target);
    if (i < 0) return;
    const p = toLocal(e);
    press = { i, id: e.pointerId, x0: e.clientX, y0: e.clientY, ox: px[i] - p.x, oy: py[i] - p.y, active: false };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id || !layout || !svg) return;
    if (!press.active) {
      if (Math.hypot(e.clientX - press.x0, e.clientY - press.y0) < 4) return;
      press.active = true;
      dragI = press.i;
      if (bootTl) finishBoot();
      svg.setPointerCapture(e.pointerId);
      root.setAttribute("data-dragging", "");
      quietI = -1;
      bus.setHighlight({ kind: "node", i: dragI });
      setDragCursor(dragI, true);
    }
    const p = toLocal(e);
    layout.pin(dragI, p.x + press.ox, p.y + press.oy);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    if (press.active && layout) {
      layout.release(dragI);
      setDragCursor(dragI, false);
      dragI = -1;
      root.removeAttribute("data-dragging");
      suppressClickUntil = performance.now() + 250;
      const over = nodeFrom(document.elementFromPoint(e.clientX, e.clientY));
      bus.setHighlight(over >= 0 ? { kind: "node", i: over } : null);
    }
    press = null;
  };
  const onClick = (e: MouseEvent) => {
    if (performance.now() < suppressClickUntil || !svg || !(e.target instanceof Node) || !svg.contains(e.target)) return;
    const i = nodeFrom(e.target);
    // detail 0: a click synthesised by assistive tech / keyboard, not a pointer
    if (i >= 0) startRun(i, e.detail > 0);
    else reset();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      if (run || logRes) {
        e.preventDefault();
        reset();
      }
      return;
    }
    const i = nodeFrom(e.target);
    if (i < 0) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      startRun(i, false);
      return;
    }
    const dir: Record<string, [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
    };
    let target = -1;
    if (dir[e.key]) {
      const [dx, dy] = dir[e.key];
      let best = Infinity;
      for (let j = 0; j < N; j++) {
        if (j === i) continue;
        const vx = px[j] - px[i];
        const vy = py[j] - py[i];
        const along = vx * dx + vy * dy;
        if (along <= 2) continue;
        const score = along + Math.abs(vx * dy - vy * dx) * 2;
        if (score < best) {
          best = score;
          target = j;
        }
      }
    } else if (e.key === "Home") target = 0;
    else if (e.key === "End") target = N - 1;
    else return;
    e.preventDefault();
    if (target >= 0) nodeEls[target]?.focus();
  };
  const onFocusIn = (e: FocusEvent) => {
    const i = nodeFrom(e.target);
    if (i < 0 || !(e.target instanceof Element) || !e.target.matches(":focus-visible")) return;
    focusI = i;
    bus.setHighlight({ kind: "node", i });
  };
  const onFocusOut = (e: FocusEvent) => {
    const i = nodeFrom(e.target);
    if (i < 0 || focusI !== i) return;
    focusI = -1;
    const h = bus.highlight();
    if (h?.kind === "node" && h.i === i) bus.setHighlight(null);
  };

  root.addEventListener("pointerover", onPointerOver);
  root.addEventListener("pointerout", onPointerOut);
  root.addEventListener("pointerdown", onPointerDown);
  root.addEventListener("pointermove", onPointerMove);
  root.addEventListener("pointerup", onPointerUp);
  root.addEventListener("pointercancel", onPointerUp);
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKeyDown);
  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("focusout", onFocusOut);

  const offHighlight = bus.onHighlight(applyHighlight);

  const io = new IntersectionObserver(
    (entries) => {
      inView = entries.some((en) => en.isIntersecting);
      syncTicker();
    },
    { rootMargin: "12% 0px" },
  );
  io.observe(root);

  const trigger = reduced
    ? null
    : ScrollTrigger.create({
        trigger: root,
        start: "top 72%",
        once: true,
        onEnter: () => {
          bootWanted = true;
          if (layout) boot();
        },
      });

  renderReadout();

  /* ---------- API ---------- */
  const setGeometry = (g: Geometry) => {
    const changed = !geo || g.w !== geo.w || g.h !== geo.h || g.compact !== geo.compact;
    geo = g;
    bind();
    if (dotEls.length !== dots.length) seedDots();
    if (!changed && layout) {
      placeAllLabels();
      writeGraph();
      return;
    }
    if (layout) {
      // a resize after the first layout: re-lay synchronously (rare, and the
      // old drawing would not fit the new box)
      if (bootTl) finishBoot();
      if (dragI >= 0) {
        layout.release(dragI);
        setDragCursor(dragI, false);
        root.removeAttribute("data-dragging");
      }
      press = null;
      dragI = -1;
      settleTween?.kill();
      settleTween = null;
      adopt(createLayout(inputFor(g), boxFor(g)));
    } else {
      startLayoutAsync(g);
    }
  };

  const destroy = () => {
    cancelIdle(taskHandle);
    task = null;
    trigger?.kill();
    io.disconnect();
    if (ticking) gsap.ticker.remove(frame);
    ticking = false;
    offHighlight();
    root.removeEventListener("pointerover", onPointerOver);
    root.removeEventListener("pointerout", onPointerOut);
    root.removeEventListener("pointerdown", onPointerDown);
    root.removeEventListener("pointermove", onPointerMove);
    root.removeEventListener("pointerup", onPointerUp);
    root.removeEventListener("pointercancel", onPointerUp);
    root.removeEventListener("click", onClick);
    root.removeEventListener("keydown", onKeyDown);
    root.removeEventListener("focusin", onFocusIn);
    root.removeEventListener("focusout", onFocusOut);
    bootTl?.kill();
    run?.tl?.kill();
    settleTween?.kill();
    gsap.killTweensOf([...nodeEls, ...gwEls, ...labelEls, ...edgeEls, ...treeEls, ...pingEls]);
    // leave the DOM neutral (React keeps it across a StrictMode remount)
    nodeEls.forEach((el) => {
      el?.removeAttribute("data-v");
      el?.removeAttribute("data-src");
      el?.removeAttribute("data-hot");
      el?.removeAttribute("data-focal");
    });
    root.removeAttribute("data-ready");
    root.removeAttribute("data-dim");
    root.removeAttribute("data-dragging");
    bus.setDepths(null);
  };

  return { setGeometry, destroy };
}

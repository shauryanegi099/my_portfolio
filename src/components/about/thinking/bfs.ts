/**
 * Plate 02.1 — breadth-first search on a grid graph.
 *
 * Every non-wall cell is a node, 4-neighbours are edges. A real queue-based
 * BFS computes d(v) for every node from the source in O(V + E); the drawing
 * then reveals the result level by level: the wavefront (violet) is the set
 * of nodes with d(v) = ⌊L⌋ for the current level L, the BFS tree (parent
 * pointers, each one level closer to the source) is drawn as hairlines.
 *
 * Interaction: the pointer cell is the source (throttled restarts); a click
 * (or drag) drops / removes walls; touch taps toggle walls. Idle: when a
 * flood has finished and rested, the source wanders a few cells.
 */
import type { CanvasSize, Frame, Pointer } from "@/components/ui/Canvas2D";
import { RGB, clamp, createTouchTap, damp, mulberry32, rgba } from "./viz";

const SPEED = 15; // wavefront speed, BFS levels per second
const HOLD = 1.25; // idle: seconds a finished flood rests before the source wanders
const THROTTLE = 0.085; // min seconds between pointer-driven restarts
const SEED = 0x5eed1;
const TOP = 46; // px kept free at the top of the figure for the readout

const RING = 4; // every RING-th BFS layer is drawn as a contour

// draw buckets (one path per bucket per frame)
const B_DOT = 0; // unvisited node
const B_FADE2 = 1; // visited by a previous wave, almost gone
const B_FADE1 = 2; // visited by a previous wave, fading
const B_SET = 3; // visited, settled
const B_RING = 4; // visited, settled, on a contour layer (d mod RING = 0)
const B_TRAIL = 5; // a few levels behind the front: the tree is still growing here
const B_MID = 6; // just behind the front
const B_F1 = 7; // one level behind the front
const B_F0 = 8; // the front: d(v) = ⌊L⌋
const B_WALL = 9;
const NB = 10;

export function createBfsViz() {
  let cols = 0;
  let rows = 0;
  let n = 0;
  let cell = 24;
  let ox = 0;
  let oy = 0;
  let wall = new Uint8Array(0);
  let seeded = new Uint8Array(0);
  let dist = new Int16Array(0);
  let parent = new Int32Array(0);
  let prevParent = new Int32Array(0);
  let queue = new Int32Array(0);
  let mark = new Uint8Array(0);
  let settle = new Float32Array(0);
  let bucket = new Int32Array(0);
  const counts = new Int32Array(NB);

  let maxDist = 0;
  let source = -1;
  let home = 0;
  let waveStart = -1e9;
  let lastRestart = -1e9;
  let clock = 0;
  let active = false;
  let reduced = false;
  let painting = false;
  let paintVal = 1;
  let lastPaint = -1;
  let hover = -1;

  let ctxRef: CanvasRenderingContext2D | null = null;
  let W = 1;
  let H = 1;

  let elD: HTMLElement | null = null;
  let elV: HTMLElement | null = null;
  let shownD = -1;
  let shownV = -1;

  const level = () => (clock - waveStart) * SPEED;
  const cx = (c: number) => ox + (c % cols) * cell + cell / 2;
  const cy = (c: number) => oy + ((c / cols) | 0) * cell + cell / 2;

  function cellAt(x: number, y: number): number {
    const i = Math.floor((x - ox) / cell);
    const j = Math.floor((y - oy) / cell);
    if (i < 0 || j < 0 || i >= cols || j >= rows) return -1;
    return j * cols + i;
  }

  /** Real BFS from `src`: distances, then a shortest-path parent for every node. */
  function runBfs(src: number) {
    dist.fill(-1);
    parent.fill(-1);
    let head = 0;
    let tail = 0;
    dist[src] = 0;
    queue[tail++] = src;
    while (head < tail) {
      const c = queue[head++];
      const d = dist[c] + 1;
      const i = c % cols;
      if (i + 1 < cols && !wall[c + 1] && dist[c + 1] < 0) {
        dist[c + 1] = d;
        queue[tail++] = c + 1;
      }
      if (i > 0 && !wall[c - 1] && dist[c - 1] < 0) {
        dist[c - 1] = d;
        queue[tail++] = c - 1;
      }
      if (c + cols < n && !wall[c + cols] && dist[c + cols] < 0) {
        dist[c + cols] = d;
        queue[tail++] = c + cols;
      }
      if (c >= cols && !wall[c - cols] && dist[c - cols] < 0) {
        dist[c - cols] = d;
        queue[tail++] = c - cols;
      }
    }
    maxDist = dist[queue[tail - 1]];

    // Any neighbour exactly one level closer is a valid BFS parent. Prefer
    // the one that walks back along the straightest ray to the source, so the
    // shortest-path tree reads as rays that bend around walls.
    const si = src % cols;
    const sj = (src / cols) | 0;
    for (let q = 1; q < tail; q++) {
      const c = queue[q];
      const want = dist[c] - 1;
      const i = c % cols;
      const j = (c / cols) | 0;
      const ax = Math.abs(i - si);
      const ay = Math.abs(j - sj);
      const xBias = (i + j) & 1 ? 0.25 : 0;
      const yBias = 0.25 - xBias;
      let best = -1;
      let score = -1;
      let s = 0;
      if (i > 0 && dist[c - 1] === want) {
        s = (i > si ? ax : 0) + xBias;
        if (s > score) {
          score = s;
          best = c - 1;
        }
      }
      if (i + 1 < cols && dist[c + 1] === want) {
        s = (i < si ? ax : 0) + xBias;
        if (s > score) {
          score = s;
          best = c + 1;
        }
      }
      if (j > 0 && dist[c - cols] === want) {
        s = (j > sj ? ay : 0) + yBias;
        if (s > score) {
          score = s;
          best = c - cols;
        }
      }
      if (j + 1 < rows && dist[c + cols] === want) {
        s = (j < sj ? ay : 0) + yBias;
        if (s > score) {
          score = s;
          best = c + cols;
        }
      }
      parent[c] = best;
    }
  }

  /** Closest non-wall cell (BFS over the grid, walls included). */
  function nearestFree(c0: number): number {
    if (!wall[c0]) return c0;
    mark.fill(0);
    let head = 0;
    let tail = 0;
    mark[c0] = 1;
    queue[tail++] = c0;
    while (head < tail) {
      const c = queue[head++];
      if (!wall[c]) return c;
      const i = c % cols;
      const nb = [i + 1 < cols ? c + 1 : -1, i > 0 ? c - 1 : -1, c + cols < n ? c + cols : -1, c - cols];
      for (const m of nb) {
        if (m >= 0 && !mark[m]) {
          mark[m] = 1;
          queue[tail++] = m;
        }
      }
    }
    return c0;
  }

  function restart(src: number) {
    prevParent.set(parent);
    source = src;
    runBfs(src);
    waveStart = clock;
    lastRestart = clock;
  }

  function seedWalls() {
    const rng = mulberry32(SEED);
    seeded.fill(0);
    const segs = clamp(Math.round(n / 110), 3, 9);
    const starts: number[] = [];
    for (let s = 0; s < segs; s++) {
      let i0 = 0;
      let j0 = 0;
      let horiz = true;
      let len = 4;
      // keep segments apart so the obstacles read as structure, not noise
      for (let attempt = 0; attempt < 24; attempt++) {
        horiz = rng() < 0.5;
        len = 3 + Math.floor(rng() * 4);
        i0 = 1 + Math.floor(rng() * Math.max(1, cols - 2 - (horiz ? len : 0)));
        j0 = 1 + Math.floor(rng() * Math.max(1, rows - 2 - (horiz ? 0 : len)));
        let ok = true;
        for (let k = 0; k < starts.length; k += 2) {
          if (Math.abs(starts[k] - i0) + Math.abs(starts[k + 1] - j0) < 6) ok = false;
        }
        if (ok) break;
      }
      starts.push(i0, j0);
      for (let k = 0; k < len; k++) {
        const i = horiz ? i0 + k : i0;
        const j = horiz ? j0 : j0 + k;
        if (i < cols && j < rows) seeded[j * cols + i] = 1;
      }
      // an occasional elbow
      if (rng() < 0.4) {
        const arm = 2 + Math.floor(rng() * 2);
        const ei = horiz ? i0 + len - 1 : i0;
        const ej = horiz ? j0 : j0 + len - 1;
        for (let k = 1; k <= arm; k++) {
          const i = horiz ? ei : ei + k;
          const j = horiz ? ej + k : ej;
          if (i < cols && j < rows) seeded[j * cols + i] = 1;
        }
      }
    }
    wall.set(seeded);
  }

  function wander() {
    const rng = Math.random;
    const si = source % cols;
    const sj = (source / cols) | 0;
    let ti = si + Math.round((rng() - 0.5) * 14);
    let tj = sj + Math.round((rng() - 0.5) * 10);
    // drift back towards the middle so the source never hugs an edge for long
    ti = Math.round(ti * 0.72 + (cols / 2) * 0.28);
    tj = Math.round(tj * 0.72 + (rows / 2) * 0.28);
    ti = clamp(ti, 1, cols - 2);
    tj = clamp(tj, 1, rows - 2);
    let c = nearestFree(tj * cols + ti);
    if (c === source) c = nearestFree(clamp(tj + 2, 0, rows - 1) * cols + clamp(ti + 3, 0, cols - 1));
    restart(c);
  }

  function paint(c: number) {
    lastPaint = c;
    if (wall[c] === paintVal) return;
    wall[c] = paintVal;
    if (paintVal && c === source) source = nearestFree(c);
    // the wave re-floods from the source and routes around the change
    restart(source);
  }

  function updateSettle(L: number, dt: number) {
    const up = reduced ? 1 : damp(dt, 28);
    const down = reduced ? 1 : damp(dt, 1.6);
    for (let c = 0; c < n; c++) {
      const d = dist[c];
      const target = d >= 0 && d <= L ? 1 : 0;
      const s = settle[c];
      settle[c] = s + (target - s) * (target > s ? up : down);
    }
  }

  function strokeEdges(ctx: CanvasRenderingContext2D, b: number, par: Int32Array) {
    const base = b * n;
    for (let k = 0; k < counts[b]; k++) {
      const c = bucket[base + k];
      const p = par[c];
      if (p < 0) continue;
      ctx.moveTo(cx(c), cy(c));
      ctx.lineTo(cx(p), cy(p));
    }
  }

  function fillNodes(ctx: CanvasRenderingContext2D, b: number, size: number, color: string) {
    const base = b * n;
    const hs = size / 2;
    ctx.beginPath();
    for (let k = 0; k < counts[b]; k++) {
      const c = bucket[base + k];
      ctx.rect(cx(c) - hs, cy(c) - hs, size, size);
    }
    ctx.fillStyle = color;
    ctx.fill();
  }

  function render(ctx: CanvasRenderingContext2D, L: number) {
    ctx.clearRect(0, 0, W, H);
    if (!n) return;

    counts.fill(0);
    for (let c = 0; c < n; c++) {
      let b: number;
      if (wall[c]) b = B_WALL;
      else {
        const d = dist[c];
        if (d >= 0 && d <= L) {
          const age = L - d;
          b =
            age < 1
              ? B_F0
              : age < 2.2
                ? B_F1
                : age < 4
                  ? B_MID
                  : age < 9
                    ? B_TRAIL
                    : d % RING === 0
                      ? B_RING
                      : B_SET;
        } else {
          const s = settle[c];
          b = s > 0.5 ? B_FADE1 : s > 0.14 ? B_FADE2 : B_DOT;
        }
      }
      bucket[b * n + counts[b]++] = c;
    }

    // BFS tree: faint where settled, brighter where it is still growing,
    // violet right behind the front; the previous tree fades out
    ctx.lineWidth = 1;
    ctx.beginPath();
    strokeEdges(ctx, B_SET, parent);
    strokeEdges(ctx, B_RING, parent);
    ctx.strokeStyle = rgba(RGB.paper, 0.055);
    ctx.stroke();

    // contours: on a grid graph two nodes at the same BFS distance are never
    // edge-adjacent, only diagonal, so joining equal-d diagonal neighbours
    // draws the isolines of d(v); every RING-th layer, once the wave has passed
    {
      ctx.beginPath();
      const base = B_RING * n;
      for (let k = 0; k < counts[B_RING]; k++) {
        const c = bucket[base + k];
        if (c % cols === cols - 1) continue;
        const d = dist[c];
        const dr = c + cols + 1;
        const ur = c - cols + 1;
        if (dr < n && dist[dr] === d) {
          ctx.moveTo(cx(c), cy(c));
          ctx.lineTo(cx(dr), cy(dr));
        }
        if (ur >= 0 && dist[ur] === d) {
          ctx.moveTo(cx(c), cy(c));
          ctx.lineTo(cx(ur), cy(ur));
        }
      }
      ctx.strokeStyle = rgba(RGB.paper, 0.22);
      ctx.stroke();
    }

    ctx.beginPath();
    strokeEdges(ctx, B_FADE1, prevParent);
    ctx.strokeStyle = rgba(RGB.paper, 0.07);
    ctx.stroke();

    ctx.beginPath();
    strokeEdges(ctx, B_TRAIL, parent);
    ctx.strokeStyle = rgba(RGB.paper, 0.2);
    ctx.stroke();

    ctx.beginPath();
    strokeEdges(ctx, B_MID, parent);
    ctx.strokeStyle = rgba(RGB.violetHi, 0.45);
    ctx.stroke();

    ctx.beginPath();
    strokeEdges(ctx, B_F1, parent);
    strokeEdges(ctx, B_F0, parent);
    ctx.strokeStyle = rgba(RGB.violet, 0.85);
    ctx.stroke();

    // nodes: the settled field keeps every RING-th layer as a contour, so the
    // distance structure stays readable after the wave has passed
    fillNodes(ctx, B_DOT, 2, rgba(RGB.paper, 0.24));
    fillNodes(ctx, B_FADE2, 2, rgba(RGB.paper, 0.26));
    fillNodes(ctx, B_FADE1, 2, rgba(RGB.paper, 0.3));
    fillNodes(ctx, B_SET, 2, rgba(RGB.paper, 0.3));
    fillNodes(ctx, B_RING, 3, rgba(RGB.paper, 0.6));
    fillNodes(ctx, B_TRAIL, 3, rgba(RGB.paper, 0.55));
    fillNodes(ctx, B_MID, 4, rgba(RGB.violetHi, 0.8));
    fillNodes(ctx, B_F1, 6, rgba(RGB.violet, 0.85));
    fillNodes(ctx, B_F0, 8, rgba(RGB.violet, 1));

    // walls
    {
      const base = B_WALL * n;
      ctx.beginPath();
      for (let k = 0; k < counts[B_WALL]; k++) {
        const c = bucket[base + k];
        ctx.rect(ox + (c % cols) * cell + 1, oy + ((c / cols) | 0) * cell + 1, cell - 2, cell - 2);
      }
      ctx.fillStyle = rgba(RGB.fog, 0.3);
      ctx.fill();
    }

    // source
    if (source >= 0) {
      const sx = cx(source);
      const sy = cy(source);
      ctx.fillStyle = rgba(RGB.paper, 1);
      ctx.fillRect(sx - 4.5, sy - 4.5, 9, 9);
      ctx.strokeStyle = rgba(RGB.paper, 0.6);
      ctx.strokeRect(sx - 9.5, sy - 9.5, 19, 19);
    }

    // where a click would land (on walls / while painting)
    if (hover >= 0 && (painting || wall[hover])) {
      ctx.strokeStyle = rgba(RGB.paper, 0.55);
      ctx.strokeRect(ox + (hover % cols) * cell + 0.5, oy + ((hover / cols) | 0) * cell + 0.5, cell - 1, cell - 1);
    }
  }

  function hud(L: number) {
    const d = Math.max(0, Math.min(Math.floor(L), maxDist));
    const v = counts[B_F0] + counts[B_F1] + counts[B_MID] + counts[B_TRAIL] + counts[B_SET] + counts[B_RING];
    if (elD && d !== shownD) {
      elD.textContent = `d = ${d}`;
      shownD = d;
    }
    if (elV && v !== shownV) {
      elV.textContent = `visited ${v}`;
      shownV = v;
    }
  }

  /** Redraw outside the loop (paused plate / reduced motion) after a control. */
  function kick() {
    if (!ctxRef || (active && !reduced)) return;
    if (reduced) waveStart = -1e9;
    const L = level();
    updateSettle(L, 1);
    render(ctxRef, L);
    hud(L);
  }

  function setup(s: CanvasSize & { reduced: boolean }) {
    ctxRef = s.ctx;
    W = s.w;
    H = s.h;
    reduced = s.reduced;
    if (s.w < 80 || s.h < TOP + 80) {
      n = 0;
      return;
    }
    cell = s.w < 560 ? 22 : 24;
    cols = Math.max(6, Math.floor((s.w - 20) / cell));
    rows = Math.max(6, Math.floor((s.h - TOP - 10) / cell));
    n = cols * rows;
    ox = Math.round((s.w - cols * cell) / 2);
    oy = Math.round(TOP + (s.h - TOP - 10 - rows * cell) / 2);

    wall = new Uint8Array(n);
    seeded = new Uint8Array(n);
    dist = new Int16Array(n);
    parent = new Int32Array(n);
    prevParent = new Int32Array(n).fill(-1);
    queue = new Int32Array(n);
    mark = new Uint8Array(n);
    settle = new Float32Array(n);
    bucket = new Int32Array(n * NB);

    seedWalls();
    home = nearestFree(Math.floor(rows * 0.56) * cols + Math.floor(cols * 0.36));
    source = home;
    runBfs(home);
    prevParent.set(parent);
    waveStart = -1e9; // poster state: the flood has already finished
    for (let c = 0; c < n; c++) settle[c] = dist[c] >= 0 ? 1 : 0;
    shownD = -1;
    shownV = -1;
  }

  function draw(f: Frame) {
    const { ctx, dt, pointer } = f;
    ctxRef = ctx;
    W = f.w;
    H = f.h;
    reduced = f.reduced;
    if (!n) {
      ctx.clearRect(0, 0, W, H);
      return;
    }
    clock += dt;
    const mouse = pointer.inside && pointer.type !== "touch";
    hover = mouse ? cellAt(pointer.x, pointer.y) : -1;
    if (painting && !pointer.down) painting = false;

    if (reduced) {
      // static: always the finished flood; the pointer re-sources it instantly
      if (hover >= 0 && !wall[hover] && hover !== source) {
        source = hover;
        runBfs(hover);
      }
      waveStart = -1e9;
    } else if (mouse) {
      if (painting) {
        if (hover >= 0 && hover !== lastPaint) paint(hover);
      } else if (hover >= 0 && !wall[hover] && hover !== source && clock - lastRestart > THROTTLE) {
        restart(hover);
      }
    } else if (active && level() > maxDist + HOLD * SPEED) {
      wander();
    }

    const L = level();
    updateSettle(L, dt);
    render(ctx, L);
    hud(L);
  }

  return {
    setup,
    draw,
    setActive(v: boolean) {
      active = v;
    },
    /** mouse / pen: drop or remove a wall, keep painting while dragging */
    onDown(p: Pointer) {
      if (p.type === "touch" || !n) return;
      const c = cellAt(p.x, p.y);
      if (c < 0) return;
      paintVal = wall[c] ? 0 : 1;
      painting = true;
      lastPaint = -1;
      paint(c);
    },
    /** touch: a tap toggles a wall */
    tap: createTouchTap((x, y) => {
      if (!n) return;
      const c = cellAt(x, y);
      if (c < 0) return;
      paintVal = wall[c] ? 0 : 1;
      paint(c);
      kick();
    }),
    reset() {
      if (!n) return;
      wall.set(seeded);
      restart(home);
      kick();
    },
    bindD(el: HTMLElement | null) {
      elD = el;
      shownD = -1;
    },
    bindV(el: HTMLElement | null) {
      elV = el;
      shownV = -1;
    },
  };
}

/**
 * The t₁ editor contents: a real, runnable breadth-first search (Python),
 * plus a tiny tokenizer for restrained syntax colouring.
 *
 *   paper     function names, numbers
 *   fog       identifiers
 *   violet-hi keywords
 *   dim       comments
 *   mute      punctuation
 */
import { C } from "./kit";

export const BFS_FILE = "bfs.py";

/** Editor metrics in device units (shared by markup and the typing driver). */
export const CODE_SIZE = 13.5;
export const CODE_LH = 22;
export const BFS_TEST_FILE = "test_bfs.py";

export const BFS_LINES = [
  "from collections import deque",
  "",
  "def bfs(graph, source):",
  "    # layer by layer, nearest first",
  "    dist = {source: 0}",
  "    queue = deque([source])",
  "    while queue:",
  "        u = queue.popleft()",
  "        for v in graph[u]:",
  "            if v not in dist:",
  "                dist[v] = dist[u] + 1",
  "                queue.append(v)",
  "    return dist",
] as const;

/** What the test panel prints once the function is written. */
export const TEST_CMD = "pytest -q test_bfs.py";
export const TEST_RESULT = "1 passed";

export type TokKind = "kw" | "fn" | "id" | "num" | "com" | "pun" | "ws";
export type Tok = { t: string; k: TokKind };

const KW = new Set(["from", "import", "def", "while", "for", "in", "if", "not", "return"]);
const FN = new Set(["bfs", "deque", "popleft", "append"]);

export function tokenize(line: string): Tok[] {
  const out: Tok[] = [];
  const re = /(#.*$)|(\d+)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|([^\sA-Za-z0-9_#]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1]) out.push({ t: m[1], k: "com" });
    else if (m[2]) out.push({ t: m[2], k: "num" });
    else if (m[3]) out.push({ t: m[3], k: KW.has(m[3]) ? "kw" : FN.has(m[3]) ? "fn" : "id" });
    else if (m[4]) out.push({ t: m[4], k: "ws" });
    else if (m[5]) out.push({ t: m[5], k: "pun" });
  }
  return out;
}

export const BFS_TOKENS: Tok[][] = BFS_LINES.map((l) => tokenize(l));

/** Leading indentation per line (typing starts after it, like auto-indent). */
export const BFS_INDENT: number[] = BFS_LINES.map((l) => l.length - l.trimStart().length);

export const TOK_COLOR: Record<TokKind, string> = {
  kw: C.violetHi,
  fn: C.paper,
  id: C.fog,
  num: C.paper,
  com: C.dim,
  pun: C.mute,
  ws: "inherit",
};

/* t₃ terminal pane: an illustrative command, labelled synthetic. */
export const SIM_CMD = "run simulation --paths 512";
export const SIM_PATHS = 512;
export const SIM_NOTE = "gbm · synthetic data";
export const SIM_DONE = "done · distribution ready";

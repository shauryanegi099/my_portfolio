/**
 * Shared helpers for Chapter 01 ("The beginning").
 *
 * Device units: every device frame is a size container that defines
 *   --u = (its own width) / K
 * so the whole screen scales like a picture of a screen while text is still
 * laid out (and rasterised) at its real size. `u(13)` is "13 device units".
 */

export const u = (n: number) => `calc(var(--u) * ${Math.round(n * 100) / 100})`;

/** Hexes mirror the tokens in globals.css (canvas + inline styles). */
export const C = {
  void: "#050506",
  ink: "#0a0a0c",
  panel: "#101013",
  raise: "#16161a",
  paper: "#ecebe6",
  fog: "#b4b3ae",
  mute: "#908f96",
  dim: "#7c7b83",
  violet: "#8b7bff",
  violetHi: "#b6abff",
  violetLo: "#2a2452",
  signal: "#5fd394",
  line: "rgba(236,235,230,0.08)",
  lineStrong: "rgba(236,235,230,0.16)",
  /* device tones: depth comes from steps between these, never shadows.
     The CRT's sunken bevel is lit from above: its bottom wall faces the
     light (lighter), its top wall faces away (darker). */
  shellCrt: "#1a1a1e",
  shellNow: "#121215",
  bevelTop: "#08080a",
  bevelSide: "#101013",
  bevelBottom: "#232328",
  recessCrt: "#060607",
  recessNow: "#070708",
  glassCrt: "#040605",
  paneEdge: "rgba(236,235,230,0.075)",
  paneRule: "rgba(236,235,230,0.06)",
  phosphor: "rgba(95,211,148,0.85)",
} as const;

/** "t₀" → { base: "t", sub: "0" } so we can typeset the subscript ourselves. */
export function splitMarker(marker: string) {
  const SUB = "₀₁₂₃₄₅₆₇₈₉";
  let base = "";
  let sub = "";
  for (const ch of marker) {
    const i = SUB.indexOf(ch);
    if (i >= 0) sub += String(i);
    else base += ch;
  }
  return { base, sub };
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Round for style strings (keeps the write cache effective). */
export const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Linear mix of two #rrggbb colours → rgb() string. */
export function mixHex(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const k = clamp01(t);
  const ch = (shift: number) => {
    const x = (pa >> shift) & 255;
    const y = (pb >> shift) & 255;
    return Math.round(x + (y - x) * k);
  };
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/**
 * Tiny imperative DOM writer for scrubbed scenes:
 *  - skips writes whose value did not change (cheap per-frame apply())
 *  - remembers the authored inline value / text of everything it touches and
 *    restores it on reset() (matchMedia revert → back to the static markup)
 */
export function makeWriter() {
  const cache = new Map<HTMLElement, Record<string, string>>();
  const original = new Map<HTMLElement, Record<string, string>>();
  const texts = new Map<HTMLElement, string>();
  const set = (el: HTMLElement | null | undefined, prop: string, value: string) => {
    if (!el) return;
    let rec = cache.get(el);
    if (!rec) {
      rec = {};
      cache.set(el, rec);
      original.set(el, {});
    }
    if (rec[prop] === value) return;
    const orig = original.get(el)!;
    if (!(prop in orig)) orig[prop] = el.style.getPropertyValue(prop);
    rec[prop] = value;
    el.style.setProperty(prop, value);
  };
  const text = (el: HTMLElement | null | undefined, value: string) => {
    if (!el) return;
    if (!texts.has(el)) texts.set(el, el.textContent ?? "");
    if (el.textContent !== value) el.textContent = value;
  };
  const reset = () => {
    original.forEach((rec, el) => {
      Object.keys(rec).forEach((p) => {
        if (rec[p]) el.style.setProperty(p, rec[p]);
        else el.style.removeProperty(p);
      });
    });
    texts.forEach((t, el) => {
      el.textContent = t;
    });
    cache.clear();
    original.clear();
    texts.clear();
  };
  return { set, text, reset };
}

export type Writer = ReturnType<typeof makeWriter>;

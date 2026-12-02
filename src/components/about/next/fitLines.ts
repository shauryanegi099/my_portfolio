/**
 * Typesetting helpers for the finale line.
 *
 * Splitting a word into inline-block letters throws kerning away (every
 * letter is shaped on its own). At finale sizes that is visible, so we measure
 * the kerned advance of every character once (in em, so it survives resizes)
 * from a hidden probe that shares the paragraph's exact font settings, then
 * lock each letter box to that advance. The same measurement gives the em
 * width of every line, which drives the fit-to-width font size.
 */

/** Greedy-free exact balance: split words into `n` lines minimising the longest line (chars). */
export function balanceWords(words: string[], n: number): number[] {
  // returns the indices of words that END a line (excluding the final word)
  const len = (a: number, b: number) =>
    words.slice(a, b).join(" ").length;
  let best: number[] = [];
  let bestMax = Infinity;
  const walk = (start: number, linesLeft: number, breaks: number[], curMax: number) => {
    if (linesLeft === 1) {
      const m = Math.max(curMax, len(start, words.length));
      if (m < bestMax) {
        bestMax = m;
        best = breaks.slice();
      }
      return;
    }
    for (let end = start + 1; end <= words.length - (linesLeft - 1); end++) {
      const m = Math.max(curMax, len(start, end));
      if (m >= bestMax) continue;
      breaks.push(end - 1);
      walk(end, linesLeft - 1, breaks, m);
      breaks.pop();
    }
  };
  if (n <= 1 || words.length <= 1) return [];
  walk(0, Math.min(n, words.length), [], 0);
  return best;
}

/**
 * Tracking indices for a set of lines: for every character, its position in
 * its own line counted from the middle of the LONGEST line (spaces count), so
 * `index × tracking` opens every line about the same axis and the lines' left
 * edges stay aligned. Pure: safe to compute at module scope / during SSR.
 */
export function trackIndices(words: string[], breaks: number[]): number[][] {
  const lengths: number[] = [];
  let cur = 0;
  words.forEach((w, wi) => {
    cur += Array.from(w).length;
    if (breaks.includes(wi) || wi === words.length - 1) {
      lengths.push(cur);
      cur = 0;
    } else {
      cur += 1; // the space
    }
  });
  const mid = (Math.max(...lengths) - 1) / 2;
  let at = 0;
  return words.map((w, wi) => {
    const n = Array.from(w).length;
    const out = Array.from({ length: n }, (_, ci) => at + ci - mid);
    at = breaks.includes(wi) ? 0 : at + n + 1;
    return out;
  });
}

export type Advances = {
  /** per word, per character advance in em (kerning + tracking included) */
  words: number[][];
  /** advance of one space in em */
  space: number;
};

/**
 * Measure kerned advances. `host` must be the element whose className carries
 * the font settings; the probe is appended to `host.parentElement` so
 * container-query units resolve identically.
 */
export function measureAdvances(host: HTMLElement, words: string[]): Advances | null {
  const parent = host.parentElement;
  if (!parent) return null;
  const probe = document.createElement("span");
  probe.className = host.className;
  probe.setAttribute("aria-hidden", "true");
  // any size works (results are normalised to em); a large one keeps precision
  probe.style.cssText =
    "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;white-space:pre;display:block;width:max-content;font-size:200px;";
  // trailing space = sentinel so the last character has a "next" position
  const text = `${words.join(" ")} `;
  probe.textContent = text;
  parent.appendChild(probe);
  try {
    const node = probe.firstChild as Text | null;
    const fs = parseFloat(getComputedStyle(probe).fontSize);
    if (!node || !fs) return null;
    const range = document.createRange();
    const lefts: number[] = [];
    for (let k = 0; k < text.length; k++) {
      range.setStart(node, k);
      range.setEnd(node, k + 1);
      lefts.push(range.getBoundingClientRect().left);
    }
    range.setStart(node, text.length - 1);
    range.setEnd(node, text.length);
    const endRight = range.getBoundingClientRect().right;
    lefts.push(endRight);

    const out: number[][] = [];
    let k = 0;
    let space = 0.25;
    words.forEach((w, wi) => {
      const adv: number[] = [];
      for (let c = 0; c < w.length; c++, k++) adv.push((lefts[k + 1] - lefts[k]) / fs);
      out.push(adv);
      if (wi < words.length - 1) {
        // the inter-word space that follows
        space = (lefts[k + 1] - lefts[k]) / fs;
        k++;
      }
    });
    return { words: out, space };
  } finally {
    probe.remove();
  }
}

/** Longest line (em) for a given set of break indices. */
export function longestLine(adv: Advances, breaks: number[]): number {
  let longest = 0;
  let cur = 0;
  adv.words.forEach((w, wi) => {
    cur += w.reduce((a, b) => a + b, 0);
    const isEnd = breaks.includes(wi) || wi === adv.words.length - 1;
    if (isEnd) {
      longest = Math.max(longest, cur);
      cur = 0;
    } else {
      cur += adv.space;
    }
  });
  return longest;
}

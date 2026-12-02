/**
 * Geometry for FIG. 3.1, the Starscale blueprint.
 *
 * Two drawing sheets, both generated from page measurements in CSS px so that
 * every dimension label on the drawing is honest about the drawing itself:
 *   desktop: a 1440 px landing page on a 12-column grid (scale 5:12)
 *   phone:   a 390 px page on a 4-column grid (scale 1:2)
 *
 * Pure data, no React. Blueprint.tsx renders it; Starscale.tsx animates it.
 */

export const TONE = {
  paper: "#ecebe6",
  fog: "#b4b3ae",
  mute: "#908f96",
  dim: "#7c7b83",
  violet: "#8b7bff",
  violetHi: "#b6abff",
  violetLo: "#2a2452",
  ink: "#0a0a0c",
  panel: "#101013",
  raise: "#16161a",
  void: "#050506",
} as const;

export type Rect = { x: number; y: number; w: number; h: number };

export type Detail =
  /** a block of display type (headline, logo, card title) */
  | { kind: "bar"; r: Rect }
  /** a thin line of body text */
  | { kind: "line"; r: Rect }
  /** an image placeholder (crossed box), optionally labelled with its px size */
  | { kind: "image"; r: Rect; label?: string }
  /** the one accent: a call to action */
  | { kind: "cta"; r: Rect };

export type BlockId = "header" | "hero" | "features" | "footer";

export type Block = {
  id: BlockId;
  r: Rect;
  /** block height in page px (dimension callout) */
  hPx: number;
  /** tone of the block in the "design" state */
  fill: string;
  /** grid span shown when the block is inspected */
  span: string;
  details: Detail[];
};

export type Sheet = {
  id: "desktop" | "phone";
  vbW: number;
  vbH: number;
  /** page width in px */
  pagePx: number;
  /** drawing scale, page px -> sheet units, as a human ratio */
  ratio: string;
  frame: Rect;
  cols: Rect[];
  blocks: Block[];
  /** x of the vertical (left) dimension line */
  dimX: number;
  /** y of the horizontal (top) dimension line */
  dimY: number;
  /** x where component tags start (right margin) */
  tagX: number;
  /** label font size in sheet units */
  font: number;
};

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

function grid(fx: number, fw: number, marginPx: number, gutterPx: number, cols: number, s: number) {
  const m = marginPx * s;
  const g = gutterPx * s;
  const colW = (fw - 2 * m - (cols - 1) * g) / cols;
  const x = (k: number) => fx + m + k * (colW + g);
  const span = (n: number) => n * colW + (n - 1) * g;
  return { x, span, colW, g, m };
}

function desktopSheet(): Sheet {
  const s = 5 / 12;
  const fx = 104;
  const fy = 46;
  const fw = 1440 * s; // 600
  const G = grid(fx, fw, 72, 24, 12, s);
  const hPx = { header: 72, hero: 576, features: 312, footer: 96 };
  const yHeader = fy;
  const yHero = yHeader + hPx.header * s;
  const yFeat = yHero + hPx.hero * s;
  const yFoot = yFeat + hPx.features * s;
  const fh = (hPx.header + hPx.hero + hPx.features + hPx.footer) * s; // 440

  const imgW = G.span(6);
  const imgH = 180;
  const cardImgH = 54;

  const blocks: Block[] = [
    {
      id: "header",
      r: r(fx, yHeader, fw, hPx.header * s),
      hPx: hPx.header,
      fill: TONE.panel,
      span: "cols 1-12 · sticky",
      details: [
        { kind: "bar", r: r(G.x(0), yHeader + 11, 34, 8) },
        { kind: "line", r: r(G.x(6), yHeader + 14.25, 24, 1.5) },
        { kind: "line", r: r(G.x(7), yHeader + 14.25, 24, 1.5) },
        { kind: "line", r: r(G.x(8), yHeader + 14.25, 24, 1.5) },
        { kind: "cta", r: r(G.x(10), yHeader + 8, G.span(2), 14) },
      ],
    },
    {
      id: "hero",
      r: r(fx, yHero, fw, hPx.hero * s),
      hPx: hPx.hero,
      fill: TONE.ink,
      span: "cols 1-5 / 7-12",
      details: [
        { kind: "bar", r: r(G.x(0), yHero + 38, G.span(5), 16) },
        { kind: "bar", r: r(G.x(0), yHero + 60, G.span(4) - 8, 16) },
        { kind: "line", r: r(G.x(0), yHero + 94, G.span(5) - 16, 1.5) },
        { kind: "line", r: r(G.x(0), yHero + 104, G.span(4) + 6, 1.5) },
        { kind: "line", r: r(G.x(0), yHero + 114, G.span(3), 1.5) },
        { kind: "cta", r: r(G.x(0), yHero + 134, G.span(2), 20) },
        {
          kind: "image",
          r: r(G.x(6), yHero + 30, imgW, imgH),
          label: `${Math.round(imgW / s)} × ${Math.round(imgH / s)}`,
        },
      ],
    },
    {
      id: "features",
      r: r(fx, yFeat, fw, hPx.features * s),
      hPx: hPx.features,
      fill: TONE.panel,
      span: "3 × cols 4",
      details: [0, 4, 8].flatMap((k, i) => [
        {
          kind: "image" as const,
          r: r(G.x(k), yFeat + 20, G.span(4), cardImgH),
          label: i === 0 ? `${Math.round(G.span(4) / s)} × ${Math.round(cardImgH / s)}` : undefined,
        },
        { kind: "bar" as const, r: r(G.x(k), yFeat + 86, G.span(3) - 10, 7) },
        { kind: "line" as const, r: r(G.x(k), yFeat + 101, G.span(4) - 14, 1.5) },
        { kind: "line" as const, r: r(G.x(k), yFeat + 110, G.span(3), 1.5) },
      ]),
    },
    {
      id: "footer",
      r: r(fx, yFoot, fw, hPx.footer * s),
      hPx: hPx.footer,
      fill: TONE.raise,
      span: "cols 1-12",
      details: [
        { kind: "bar", r: r(G.x(0), yFoot + 13, 26, 7) },
        { kind: "line", r: r(G.x(0), yFoot + 27, G.span(3), 1.5) },
        { kind: "line", r: r(G.x(6), yFoot + 16, 36, 1.5) },
        { kind: "line", r: r(G.x(8), yFoot + 16, 36, 1.5) },
        { kind: "line", r: r(G.x(10), yFoot + 16, 36, 1.5) },
      ],
    },
  ];

  const cols = Array.from({ length: 12 }, (_, k) => r(G.x(k), fy, G.colW, fh));

  return {
    id: "desktop",
    vbW: fx + fw + 84,
    vbH: fy + fh + 18,
    pagePx: 1440,
    ratio: "1 : 2.4",
    frame: r(fx, fy, fw, fh),
    cols,
    blocks,
    dimX: fx - 30,
    dimY: fy - 22,
    tagX: fx + fw + 18,
    font: 10.5,
  };
}

function phoneSheet(): Sheet {
  const s = 1 / 2;
  const fx = 62;
  const fy = 42;
  const fw = 390 * s; // 195
  const G = grid(fx, fw, 16, 16, 4, s);
  const hPx = { header: 56, hero: 360, features: 336, footer: 88 };
  const yHeader = fy;
  const yHero = yHeader + hPx.header * s;
  const yFeat = yHero + hPx.hero * s;
  const yFoot = yFeat + hPx.features * s;
  const fh = (hPx.header + hPx.hero + hPx.features + hPx.footer) * s; // 420
  const imgW = G.span(4);
  const imgH = 80;
  const row = (hPx.features * s) / 3;

  const blocks: Block[] = [
    {
      id: "header",
      r: r(fx, yHeader, fw, hPx.header * s),
      hPx: hPx.header,
      fill: TONE.panel,
      span: "cols 1-4 · sticky",
      details: [
        { kind: "bar", r: r(G.x(0), yHeader + 10, 26, 8) },
        { kind: "line", r: r(fx + fw - 8 - 16, yHeader + 10.5, 16, 1.5) },
        { kind: "line", r: r(fx + fw - 8 - 16, yHeader + 16, 16, 1.5) },
      ],
    },
    {
      id: "hero",
      r: r(fx, yHero, fw, hPx.hero * s),
      hPx: hPx.hero,
      fill: TONE.ink,
      span: "cols 1-4",
      details: [
        {
          kind: "image",
          r: r(G.x(0), yHero + 12, imgW, imgH),
          label: `${Math.round(imgW / s)} × ${Math.round(imgH / s)}`,
        },
        { kind: "bar", r: r(G.x(0), yHero + 106, G.span(4) - 18, 12) },
        { kind: "bar", r: r(G.x(0), yHero + 122, G.span(3), 12) },
        { kind: "line", r: r(G.x(0), yHero + 144, G.span(4) - 8, 1.5) },
        { kind: "cta", r: r(G.x(0), yHero + 154, G.span(2), 14) },
      ],
    },
    {
      id: "features",
      r: r(fx, yFeat, fw, hPx.features * s),
      hPx: hPx.features,
      fill: TONE.panel,
      span: "3 × cols 1-4",
      details: [0, 1, 2].flatMap((j) => {
        const y0 = yFeat + j * row;
        return [
          { kind: "image" as const, r: r(G.x(0), y0 + 10, G.span(1) + 6, 36) },
          { kind: "bar" as const, r: r(G.x(1) + 6, y0 + 14, 84, 7) },
          { kind: "line" as const, r: r(G.x(1) + 6, y0 + 28, G.span(3) - 6, 1.5) },
          { kind: "line" as const, r: r(G.x(1) + 6, y0 + 36, G.span(2), 1.5) },
        ];
      }),
    },
    {
      id: "footer",
      r: r(fx, yFoot, fw, hPx.footer * s),
      hPx: hPx.footer,
      fill: TONE.raise,
      span: "cols 1-4",
      details: [
        { kind: "bar", r: r(G.x(0), yFoot + 11, 22, 7) },
        { kind: "line", r: r(G.x(0), yFoot + 26, G.span(2) + 10, 1.5) },
        { kind: "line", r: r(G.x(0), yFoot + 33, G.span(2) - 6, 1.5) },
      ],
    },
  ];

  const cols = Array.from({ length: 4 }, (_, k) => r(G.x(k), fy, G.colW, fh));

  return {
    id: "phone",
    vbW: fx + fw + 66,
    vbH: fy + fh + 16,
    pagePx: 390,
    ratio: "1 : 2",
    frame: r(fx, fy, fw, fh),
    cols,
    blocks,
    dimX: fx - 26,
    dimY: fy - 20,
    tagX: fx + fw + 14,
    font: 9.5,
  };
}

export const SHEETS = { desktop: desktopSheet(), phone: phoneSheet() } as const;

/** total page height in px for a sheet (sum of its blocks) */
export const pageHeightPx = (sheet: Sheet) => sheet.blocks.reduce((a, b) => a + b.hPx, 0);

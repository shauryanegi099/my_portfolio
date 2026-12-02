# Shaurya Negi: Cinematic Edition

A two-page personal portfolio.

- **`/` The engineering interface.** The name opens the page: it compiles
  out of code glyphs letter by letter, a live vector field wraps the
  letterforms like iron filings, letters thicken under the cursor, and on
  scroll the name docks into the header. The hero terminal is a real prompt
  (`help`, `skills`, `projects`, `cd work`, or `play` to watch `/about` as a
  film). Then an interactive skill graph you can run breadth-first search
  on, project figures driven by real math (Monte Carlo GBM, a reflowing
  layout), and a typographic record.
- **`/about` The human behind the code.** An interactive documentary in an
  opening and five chapters, played over one continuous WebGL particle film
  that reorganises itself for each chapter. The camera keeps going down a
  layer: the film ignites from one point, you fly through the opening
  sentence and through each chapter's giant numeral, the maths chapter's
  plates turn in 3D while the film draws their mathematics, Starscale's
  pipeline closes into Lazybull's loop, and the ending pulls back to end
  credits. "Index" in the header opens a chapter list where the film itself
  previews each chapter; "Play" makes the page play itself like a film; and
  "Sound" turns on a score synthesised live in the browser (no audio files).
  The film has depth of field and leaves light trails when it moves.

Stack: Next.js 16 (App Router, Turbopack) · React 19 · Tailwind CSS v4 ·
GSAP 3.15 (ScrollTrigger, SplitText, DrawSVG, ScrambleText, MotionPath, Flip)
· Lenis · three.js / React Three Fiber · d3-force · KaTeX (server-rendered).

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

> The original working folder's name ends with a space
> (`shaurya negi portfolio `). If yours does too, quote the path in shell
> commands.

## Edit the content

All copy and facts live in `src/content/`. Components never hard-code copy.

| File | What |
|---|---|
| `site.ts` | name (the hero masthead), status line, **social links**, canonical URL |
| `landing.ts` | hero tagline, intro, terminal lines, gateway copy (the terminal's commands read from all of these files) |
| `skills.ts` | skills inventory (`confirmed: false` hides an item) + graph edges |
| `projects.ts` | Lazybull Quant Master, Starscale |
| `achievements.ts` | the record |
| `story.ts` | every line of the /about story |
| `equations.ts` | TeX source for all typeset maths |

### Placeholders to fill before deploying

Anything not provided yet renders with a visible violet `‹placeholder›`
marker. Search for `placeholder: true` and `PLACEHOLDER`:

- `site.ts`: GitHub URL, LinkedIn URL, email, canonical site URL
  (`site.url` also feeds the canonical links, `robots.txt`, `sitemap.xml`,
  the share-image URLs and the JSON-LD; real profile links join the JSON-LD
  `sameAs` automatically once their `placeholder` flag is `false`)
- `projects.ts`: Lazybull public link, Starscale link, **your role at Starscale**
- `story.ts`: Starscale specifics (role, timeline, a project you're proud of)
- `skills.ts`: C++ is hidden until you set `confirmed: true`

### Share images

`src/app/opengraph-image.jpg` and `src/app/about/opengraph-image.jpg` (plus
the `twitter-image` copies and `.alt.txt` files) are 2× screenshots of the
real pages. Regenerate them after changing the hero or the opening, convert
to JPEG (quality ~88) and replace the files:

```bash
node scripts/shot.mjs --path / --w 1200 --h 630 --dpr 2 --wait 5500 --out /tmp/og-home.png
node scripts/shot.mjs --path /about --w 1200 --h 630 --dpr 2 --wait 8000 --out /tmp/og-about.png
```

## Architecture

```
src/
  app/                 layout (fonts, providers), / and /about routes
  content/             all copy + facts (edit here)
  lib/                 gsap registration + eases, hooks, server-side KaTeX
  components/
    system/            SmoothScroll (the one clock), PageTransition,
                       Cursor, SiteHeader
    ui/                Canvas2D, SplitReveal, Scramble, Counter, Magnetic,
                       Equation, Placeholder, SectionHeader
    landing/           sections of /
    about/             chapters of /about, HUD, floating maths, Letterbox,
                       ChapterIndex, ChapterTitle (the slate)
      stage/           the WebGL particle film (lazy, client-only) and
                       stageBus, the contract between film and chapters
      slate/           the chapter numeral (canvas)
DESIGN.md              art direction + engineering contract
scripts/               headless screenshot tools used for visual QA
```

**One clock.** Lenis is driven by `gsap.ticker`; ScrollTrigger updates on
Lenis' scroll; every 2D canvas ticks on the same ticker (and pauses
offscreen); the WebGL stage only *reads* scroll.

**Motion is optional.** `prefers-reduced-motion` turns off smooth scroll,
pins, scrubbing, parallax and idle animation. Every section lands in a
readable final state.

## Visual and performance QA

Headless Chrome through puppeteer-core and your local Chrome. WebGL runs on
the real GPU through ANGLE/Metal (`--swiftshader` forces the software
renderer). The tools target the dev server on port 3210 by default; pass
`--base http://localhost:3211` to test a production build
(`npm run build && npm start -- --port 3211`).

```bash
# screenshots (also --mobile, --reduced, --hover x,y, --click x,y, --y px, --dpr 2)
node scripts/shot.mjs --path /about --target "#ch-lazybull" --shots 0,0.5,1 --out /tmp/x.png
# every section of both pages at 5 viewports, plus a console-error / overflow report
node scripts/capture-all.mjs --out /tmp/review [--reduced] [--only desktop,phone]
# scroll a page like a user: frame times per section, long tasks, CLS, LCP
node scripts/perf-probe.mjs --path /about [--mobile --w 390 --h 844] [--out /tmp/perf.json]
```

On battery Chrome's energy saver caps every page (even `about:blank`) at
30fps, so frame times read 33.3ms flat. Plug in, or pass `--uncapped` to
`perf-probe.mjs` to measure what a frame actually costs.

The film language of `/about` (slates, letterbox, index, the `stageBus`
contract) is documented in `DESIGN.md` section 7.

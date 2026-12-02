# DESIGN.md: Shaurya Negi, Cinematic Edition

The art-direction and engineering contract for this site. Every section is
built against this file. If something here conflicts with your instinct,
this file wins.

---

## 0. The motive (one idea, every channel serves it)

**"A system that is still running."**

The person behind this site turns curiosity into running systems. The site
behaves like one: a precise, live instrument.

- **Page 01 `/` (The engineering interface)** is the *instrument panel*:
  crisp Swiss editorial layout, monospace metadata that carries real
  information, live scientific figures you can poke. Reaction we want:
  *"This person knows how to build."*
- **Page 02 `/about` (The human behind the code)** is the *source*: you step
  inside the machine. One continuous WebGL particle film keeps reorganising
  itself into each chapter (dust → a screen → a lattice → a mathematical
  surface → a blueprint → Monte Carlo paths → a distribution → a
  constellation → an expanding network). Reaction we want: *"Who is this
  person? I want to know more."* Page 02 is the highlight of the site.

**Restraint frames spectacle.** The UI is quiet (near-black, off-white,
grey). Spectacle lives in exactly one place per moment. Violet is the only
chromatic accent. Green means *live*, nothing else.

---

## 1. Hard rules (non-negotiable)

1. **Never invent facts.** No dates, years, numbers, clients, users, revenue,
   trading results, tools, languages or awards beyond what's in
   `src/content/*`. If you need something that isn't there, use
   `<Placeholder>` (src/components/ui/Placeholder.tsx) with a short
   instruction, e.g. `<Placeholder>add role</Placeholder>`.
2. **All copy comes from `src/content/*.ts`.** Do not write new marketing copy
   inline. Tiny functional UI strings (figure captions for your own
   visualization, control labels like "k = 3", aria labels, "Fig. 4") are
   fine. If you believe a line of copy is missing, add it to the relevant
   content file in the same voice (short, intelligent, slightly
   unconventional, never LinkedIn-speak) and keep it minimal.
3. **Synthetic data must be labelled as synthetic.** Anything that looks like
   finance shows "synthetic" / "illustrative" nearby. No fake performance
   numbers (no returns %, no Sharpe values, no P&L).
4. **Skills are an inventory, not proficiency.** Never show bars, %, levels or
   stars. Use `SKILLS` (already filtered to confirmed ones; C++ is hidden).
5. **Accessibility is law.** Semantic headings (one `h1` per page, `h2` per
   section/chapter), decorative canvases `aria-hidden` (or a `label` when
   the figure carries meaning), visible `:focus-visible`, keyboard-reachable
   controls (real `<button>`s), no information conveyed by motion alone.
6. **Reduced motion is law.** Under `prefers-reduced-motion: reduce`: no
   scrub, no pin-driven animation, no parallax, no idle motion. Content lands
   in its final, readable state. Use `gsap.matchMedia()` or the early-return
   pattern used in `src/components/ui/*`.
7. **No new npm dependencies.** Everything you need is installed: `gsap`
   (+ all plugins incl. SplitText, ScrambleText, DrawSVG, MotionPath, Flip,
   CustomEase, Observer), `@gsap/react`, `lenis`, `motion` (motion/react),
   `three`, `@react-three/fiber`, `@react-three/drei`,
   `@react-three/postprocessing`, `postprocessing`, `d3-force`, `katex`
   (server-side only).
8. **Stay in your lane.** Only edit the files your task owns. Shared files
   (`src/lib/*`, `src/components/ui/*`, `src/components/system/*` except
   SiteHeader, `src/app/*`, `src/content/*` except to add missing copy keys,
   `DESIGN.md`) are read-only unless your task says otherwise. If a shared
   primitive is missing something, work around it locally inside your own
   files.

---

## 2. Visual system

### 2.1 Colour (tokens in `src/app/globals.css`, Tailwind classes generated)

| Token | Hex | Use |
|---|---|---|
| `void` | `#050506` | /about film ground, overlays |
| `ink` | `#0a0a0c` | page ground |
| `panel` | `#101013` | one tone step up (figures, rows on hover) |
| `raise` | `#16161a` | two steps up (active states) |
| `paper` | `#ecebe6` | primary text. Never pure white |
| `fog` | `#b4b3ae` | secondary text, body copy |
| `mute` | `#908f96` | captions, labels (6.4:1 on void) |
| `dim` | `#7c7b83` | metadata at rest, axis ticks (4.9:1 on void: every text token passes WCAG AA) |
| `line` / `line-strong` | paper @ 8% / 16% | hairlines: sparing, functional only |
| `violet` | `#8b7bff` | THE accent: active state, highlight path, one series |
| `violet-hi` | `#b6abff` | violet text on dark |
| `violet-lo` | `#2a2452` | violet fills, tracks |
| `signal` | `#5fd394` | live status ONLY (running, building, ok) |

Canvas code should use the same hexes (rgba of them) so drawings match type.

**Never:** gradient backgrounds, gradient text, glowing blobs, glassmorphism /
backdrop-blur cards, soft drop shadows on resting elements, rounded "card
grids", icon-topped feature cards, emoji.

### 2.2 Type

- **Host Grotesk** (`font-sans`, variable 300–800) for everything editorial:
  headlines, statements, body. Headlines are tight (`text-hero`,
  `text-display`, `text-title` already carry negative tracking + tight
  leading). Weight 500 for display; 400 for body; animate the weight axis
  (`font-variation-settings: "wght" N` or `font-weight`) for kinetic moments.
- **Geist Mono** (`font-mono`) for system labels, metadata, coordinates,
  section indices, values, terminal accents. Use the utilities:
  - `mono-label`: 11px, uppercase, +0.08em tracking (labels, indices)
  - `mono-text`: 13px, normal case (values, code-ish lines)
- Mono labels must carry information (an index, a value, a unit, a state).
  No decorative strings of meta noise.
- **Math** is typeset by KaTeX on the server: `<Equation name="gbm" />`
  (keys in `src/content/equations.ts`). Size it with font-size on the
  wrapper. Never hand-write equations as plain text.
- Scale (use these, don't invent new sizes): `text-hero`, `text-display`,
  `text-title`, `text-statement`, `text-lead`, `text-base`, `text-sm`,
  `mono-label`, `mono-text`.
- Headlines ≤ 2 lines on desktop where possible; `text-balance-safe` on h2s.

### 2.3 Layout

- Page gutter: `gutter` utility (16px phones → 48px desktop). Max width:
  `frame` utility (112rem). 12-column grid (`grid grid-cols-12 gap-x-4
  md:gap-x-6`).
- Left-anchored, asymmetric compositions. Center only one moment per page.
- Section rhythm on the landing page: `py-28 md:py-40`. Every landing section
  starts with `<SectionHeader index label title intro />`.
- Figures (live visualizations) sit in an "instrument frame": the canvas on
  `bg-panel` (or transparent on /about), four tiny corner ticks (8px L-shapes
  in `line-strong`), a mono caption underneath: `FIG. N` + one-line
  description + an interaction hint. Square corners (no border-radius) on
  figures; `rounded-full` only for dots and pills.
- No horizontal overflow at any width (test 360px). Long words: `break-words`.

### 2.4 Shared building blocks (read the source before using)

| Import | What |
|---|---|
| `@/lib/gsap` | `gsap, ScrollTrigger, SplitText, ScrambleTextPlugin, DrawSVGPlugin, MotionPathPlugin, CustomEase, Flip, Observer, useGSAP`. ALWAYS import GSAP from here. Eases `"glide"`, `"swift"`, `"snap"` are registered. |
| `@/lib/hooks` | `useMediaQuery, usePrefersReducedMotion, useFinePointer, useIsDesktop, useIsPhone, useMounted, useIsomorphicLayoutEffect, env` (`env.tier()` → "high" / "mid" / "low") |
| `@/components/ui/Canvas2D` | THE 2D canvas primitive: DPR, resize, shared ticker, offscreen pause, pointer, reduced motion. Use it for every 2D visualization. |
| `@/components/ui/SplitReveal` | Kinetic text: `variant="rise" \| "blur" \| "fade"`, `type="lines" \| "words" \| "chars"`, `trigger="view" \| "mount" \| "manual"` |
| `@/components/ui/Scramble` | Mono label decode (short labels only) |
| `@/components/ui/Counter` | Count-up number (tabular) |
| `@/components/ui/Magnetic` | Magnetic hover wrapper for CTAs / links |
| `@/components/ui/Equation` | `<Equation name="..." />` KaTeX output |
| `@/components/ui/Placeholder` | Visible marker for owner-supplied content |
| `@/components/ui/SectionHeader` | Landing section header |
| `@/components/about/ChapterTitle` | /about chapter title card (enter + scrubbed exit) |
| `@/components/system/PageTransition` | `TransitionLink` (internal links, use for ALL internal navigation), `usePageTransition()` |
| `@/components/system/SmoothScroll` | `useLenis()`, `getLenis()`, `scrollToTarget()` |
| `@/components/about/stage/stageBus` | shared mutable bus between /about DOM and the WebGL stage |

Cursor hooks: add `data-cursor="link" | "drag" | "crosshair" | "hide"` and/or
`data-cursor-label="Open"` to elements; the global cursor reacts.

---

## 3. Motion system

- **One clock.** Every per-frame thing runs on `gsap.ticker` (Lenis is driven
  by it; ScrollTrigger reads it). The only exception is R3F's own render
  loop, which only *reads* shared values (refs / stageBus), never owns
  scroll.
- **Eases.** `glide` (fast attack, long settle) is the default. `swift` for
  symmetric wipes. Never linear except scrubbed tweens (`ease: "none"` under
  `scrub`). No bounce. `elastic` only for magnetic release.
- **Durations.** Entrances 0.9–1.5s; micro-interactions 0.25–0.5s; scrubbed
  scenes use `scrub: 0.6–1` for a damped feel.
- **Rhythm.** Intense sequences are followed by stillness. Not everything
  moves. One signature move per section, not fade-up-on-everything.
- **Performance.** Animate `transform` / `opacity` (and `clip-path` for
  wipes). `filter: blur()` only on text blocks, short and not continuous.
  Never set React state per frame; write to refs / DOM / quickSetter. Pause
  canvases offscreen (`Canvas2D` does it). Avoid layout reads inside ticks.
- **Cleanup.** All GSAP inside `useGSAP(() => {...}, { scope })` (auto
  revert). Event listeners removed in cleanups. three.js geometries /
  materials / textures disposed.
- **Pins.** Use `pin: true` with `anticipatePin: 1` on desktop only (≥1024px)
  via `gsap.matchMedia()`. Mobile gets a deliberately designed non-pinned
  (or lightly pinned) variant, not a squeezed desktop.
- **Reduced motion:** see Rule 6.

### Breakpoints

- **Desktop (≥1024px, fine pointer):** full cinematic: pins, horizontal
  scroll, cursor interactions.
- **Tablet (768–1023px):** most choreography, lighter pins, touch-friendly.
- **Phone (<768px):** designed for thumbs: vertical narratives, horizontal
  *swipe* (CSS scroll-snap) instead of pinned horizontal scroll, fewer
  particles, larger hit targets (≥44px), tap instead of hover.

---

## 4. Engineering rules (Next.js 16.4 / React 19.3)

- This is Next 16 (Turbopack). Docs: `node_modules/next/dist/docs/`.
  `cacheComponents` is OFF (classic unmount on navigation).
- Components using hooks, GSAP, canvas, motion → `"use client"` at top.
- WebGL: only inside `src/components/about/stage/` (one canvas for the whole
  /about page, mounted via `StageMount` with `ssr: false`). Do NOT create
  other WebGL contexts. 3D-looking plates use Canvas2D with manual
  projection.
- Lint runs React Compiler rules (eslint-config-next 16):
  - no `setState` synchronously inside an effect body (derive, or use
    `useSyncExternalStore`, or set state from an event/callback)
  - no reading/writing `ref.current` during render (do it in effects /
    handlers; `useIsomorphicLayoutEffect` to sync latest props into refs)
  - stable hooks deps
- Hydration: anything random / time-based renders after mount (`useMounted`)
  or is seeded deterministically (use a seeded PRNG, e.g. mulberry32).
- Pins: create ScrollTriggers in DOM order where possible. The app calls
  `ScrollTrigger.sort()` + `refresh()` after each route mounts, so pin
  spacing above you is accounted for. Never call `ScrollTrigger.killAll()`
  or `ScrollTrigger.getAll().forEach(kill)` (other sections own theirs).
- Verification you MUST run before finishing (both must be clean for your
  files):
  - `npx tsc --noEmit -p .`
  - `npx eslint <your files>`
  Do **not** run `next build` or `next dev` (one dev server is already
  running at http://localhost:3210 and builds lock each other). You MAY
  fetch pages from the running server (`curl -s localhost:3210/...`) to
  check for SSR errors.
- **Look at your work.** A headless-Chrome screenshot tool talks to the
  running dev server and prints console errors + horizontal-overflow
  warnings (run it from the project root; if the folder name has spaces,
  quote the path):
  ```bash
  node scripts/shot.mjs \
    --path /about --target "#ch-thinking" --shots 0,0.3,0.6,0.9 \
    --w 1440 --h 900 --out "/abs/scratch/dir/thinking.png"
  ```
  Options: `--at 0.5` (single shot at 50% through the target's scroll
  range), `--y 2400`, `--mobile --w 390 --h 844`, `--reduced`,
  `--hover x,y`, `--click x,y`, `--wait ms`. Then open the PNGs with the
  Read tool and critique them honestly against this file. WebGL renders in
  software (SwiftShader) in headless mode, so it is slower but works.
  Other agents edit other files concurrently: if a page errors because of a
  file you don't own, wait a minute and retry. Never edit their files.

---

## 5. Section specs

> These are the original build specs. Where a section was later restaged
> (the opening, chapter titles, Chapter 02's track, the Starscale to Lazybull
> evolution scene, the ending), section 7 and the components' own header
> comments are current.

### LANDING `/`

#### A. SiteHeader + Hero (`system/SiteHeader.tsx`, `landing/Hero.tsx`, `landing/VectorField.tsx`, `landing/TerminalCard.tsx`)

**SiteHeader** (global, fixed, both routes, 64px, `z-50`). Left: wordmark
"Shaurya Negi" (sans, 15px, medium) → `/`. Middle (≥md): nav from
`landingNav` as `mono-label` links (on `/` they smooth-scroll to anchors; on
`/about` they navigate to `/#anchor` via TransitionLink). Right: live status
(`status-dot` + `site.status.short`, mono-label, hidden <sm) and a link to the
other page ("About ↗" on `/`, "← Interface" on `/about`). Hides on scroll down,
reappears on scroll up (translateY, glide), with a subtle `bg-ink/80` only
after scrolling past 40px (no blur). On `/about` the header is more minimal:
wordmark + back link only, `mix-blend-mode: difference` so it reads over the
film. Mobile: wordmark + status dot + a single page link; no hamburger.

**Hero** (`#top`, `min-h-[100svh]`). **The name is the masthead**: a visitor
must know whose site this is in the first second. `h1#hero-title` sets
`site.name` edge to edge of its column with container units (one line from
md, `calc(100cqw/5.6)`; two lines on phones, `calc(100cqw/3.42)`; both capped
by `svh`), sans 500 at `-0.045em`. Each letter's advance is locked to the
font's kerned width (`measureAdvances`) so the glyph swap and the weight lens
below never reflow the line. Under the name: `hero.headline` as the tagline
(lines rise out of masks), `hero.intro` (`text-lead text-fog`, max ~36ch) and
`hero.facts` as a compact mono key/value row; the **TerminalCard** sits in the
right column. Foot of the hero: a quiet status bar with `hero.directions` as
three mono items, plus the figure caption `FIG. 1 · Vector field. Your cursor
is a point charge. Click to pulse.` and a live readout `|F| = 0.732  (x 0.41,
y 0.62)`.

- **Entrance, "the name compiles"**: each letter arrives as a cycling code
  glyph (mono, violet-hi, an overlay so the baseline never jumps) and locks
  into its letterform left to right with a little jitter, striking at weight
  720 and settling to 500 while it sends a small pulse into the field. The
  rest of the hero follows ~1s later.
- **Lens** (fine pointers): letters near the cursor thicken (up to +230
  weight, gaussian falloff). **Click** (outside controls): the letters kick in
  a wave travelling out from the pointer, and the field pulses.
- **Scroll**: from 1024px the name rides up and shrinks about its cap centre
  until it lands exactly on the header wordmark, which takes over; below
  1024 the name crossfades into the wordmark as it passes under the header.
  On `/` the header wordmark is hidden while the name is on screen (the name
  *is* the wordmark) and the header stays shown through the hero. The rest of
  the hero parallaxes up slower than the page; the field fades to 0.4.
- **Reduced motion**: the name is simply there, filings static, wordmark
  visible.

**TerminalCard**: types `hero.terminal` (cmd typed char by char with caret,
output prints, ~0.6s pauses; total < 6s), then becomes a real prompt. The
interpreter (`landing/hero/shell.ts`) is pure and only reads `src/content/*`:
`help`, `whoami`, `ls`, `cd stack|work|record|about|~`, `skills`,
`projects`, `record`, `contact`, `open github|linkedin|email|about`, `play`
(goes to `/about?play=1`, the documentary plays itself), `clear`, `echo`,
`date`. Tab completes, ↑/↓ walk history, output is an `aria-live` log, and
placeholder links say that they are placeholders. It is one card, not the
site: the rest of the page never pretends to be a terminal.

**VectorField** (Canvas2D, full-bleed): a grid of short line segments (~28px
spacing desktop, ~34px phone) oriented along a smooth flow field (sum of a
couple of slow-rotating sinusoidal/curl terms) PLUS a dipole/point-charge
field around the cursor (segments align to the field around the pointer,
lengthen and brighten near it; a few nearest turn violet). Lines in paper at
6–22% alpha, length 6–18px. Click: emits a radial pulse (ring wave that
rotates segments as it passes). Touch: the touch point is the charge. Intro:
segments fade/scale in radially from the headline's corner over ~1.2s. Must
hold 60fps: ≤ ~2,500 segments, single path per alpha bucket, no per-segment
`stroke()` calls (batch into a few `beginPath`/`stroke` by alpha band).
Reduced motion: static field, still reacts to pointer per move.

**The name field** (same canvas, `nameRef`/`apiRef` props): the letters of
the masthead are rasterised and a two-pass distance transform (4px cells)
gives every nearby point its distance to the ink and its nearest edge.
Filings on a jittered ~10px grid (9px on phones) lie tangent to the outlines,
like iron filings around a magnet, and blend into the ambient flow with
distance; the coarse lattice yields inside the band. A slow light sweeps
across them every ~11.5s, pulses rotate them, the cursor charges them (violet
when strongly lit). The hero drives it through `FieldApi`: `pulseAt` (each
letter locking in, clicks), `setHalo` (filings off while the name moves) and
`refreshName` (re-rasterise after fonts load or the layout changes).

#### B. Stack (`landing/Stack.tsx`, `landing/SkillGraph.tsx`)

`#stack`. `<SectionHeader index="01" label="Stack" title={skillsCopy.title}
intro={skillsCopy.intro} aside={note} />`. Body: left column (lg:4/12) lists
categories (`SKILL_CATEGORIES`) with their skills as text (accessible,
scannable; mono code + label + note). Hovering a list item highlights its
node and vice versa. Right (lg:8/12): **SkillGraph**, an interactive
"technical constellation" in an instrument frame (~620px tall desktop, 440px
phone):
- Layout with `d3-force` (forceLink, forceManyBody, forceCollide, a weak
  per-category cluster force (forceX/forceY to 4 quadrant anchors)), seeded,
  pre-run ~300 ticks synchronously so it appears settled, then a gentle
  alive drift. Render SVG (nodes ≤ 20) or Canvas2D, your call; SVG keeps it
  accessible (each node a focusable `<g role="button" tabindex=0
  aria-label>`).
- Nodes: small squares (categories distinguished by shape or a mono code
  tag, NOT by four different colours); label in mono 11px next to the node.
  Edges: hairlines (paper 12%). Faint "signal" dots travel along edges.
- Hover a node: its neighbourhood brightens, others dim to 25%.
- Click (or Enter/Space) a node: run a **real BFS** (use `skillAdjacency()`)
  from it, animated level by level (each level ~280ms): visited nodes
  light violet, tree edges draw (DrawSVG), level numbers appear by nodes. A
  mono readout bar under the graph prints the live traversal:
  `bfs("next.js") → next.js · react · node.js · javascript · …` +
  `depth 3 · visited 17/17`. Clicking empty space resets.
- Drag nodes on desktop (`data-cursor="drag"`), the simulation reheats.
- Phone: no dragging; tap = BFS; graph scales to width.
- Show `skillsCopy.edgeLegend` as a figure caption (`FIG. 2`... numbering:
  hero = Fig. 1, stack = Fig. 2, Lazybull = Fig. 3, Starscale = Fig. 4).

#### C. Work (`landing/Work.tsx`, `landing/LazybullFigure.tsx`, `landing/StarscaleFigure.tsx`)

`#work`. `<SectionHeader index="02" label="Work" title={workCopy.title} />`.
Two projects from `PROJECTS`, each a distinct composition (not cards):

**Lazybull Quant Master** (feature, first). Desktop: text lg:5/12 left
(era + `status-dot` "Now · Building", name in `text-title`/display,
`oneLiner` as statement, `description`, `areas` as a mono list, `role`,
links (`href: null` + `placeholder` → render `<Placeholder>link pending</Placeholder>`)).
Right lg:7/12: **LazybullFigure** (Canvas2D, ~560px): Monte Carlo price paths
under geometric Brownian motion (seeded PRNG): ~48–64 paths fanning from S₀
across the time axis, drawn progressively ("simulating") then breathing
(re-simulate a few paths every few seconds with a crossfade). Faint axes with
mono ticks (t, S), the mean path in paper, 5th–95th percentile band edges in
violet. Hover: a vertical time cursor; on the right edge a live histogram of
the cross-section at that t (rotated, bars in violet-lo/violet) +
readouts (`t = 0.62`, `mean`, `p5`, `p95`, all synthetic). Show
`<Equation name="gbm" />` in the figure corner. Caption from
`project.figure` (must say synthetic / illustrative).

**Starscale** (second, mirrored: figure left, text right). **StarscaleFigure**:
a website wireframe (header bar, hero block, 3-column feature row, footer)
made of rectangles that reflow between desktop → tablet → phone breakpoints
every ~3s using Flip (or manual lerp), with dimension labels
(`hero · 1200×560` style) and a breakpoint indicator (`1440 → 768 → 390`).
On hover a block highlights and shows its grid spec. It starts as scattered
points ("stars") that snap into the layout when scrolled into view (the
name: stars → scale). Caption from `project.figure`.

Mobile: text first, then figure, full width.

#### D. Record + Gateway + Footer (`landing/Record.tsx`, `landing/Gateway.tsx`, `landing/SiteFooter.tsx`)

**Record** `#record`: `<SectionHeader index="03" label="Record"
title={recordCopy.title} />` then a typographic table of `ACHIEVEMENTS` (no
cards, no trophies). Each row (full width, 12-col): huge `metric` (Host
Grotesk light → weight animates up on hover; `Counter` for numeric 1600), the
`title` (text-title-ish), `context` + `category` (mono), `detail`. Rows
separated by space and a single hairline. Entrance: rows reveal with a
clip-path wipe left→right staggered. Hover (desktop): row background steps to
`panel`, a violet tick draws at the left, the metric weight goes 300→650.
Phone: metric above text.

**Gateway** `#about-gate`: the hand-off to page 02, a full-viewport scene.
`gateway.lead` small, `gateway.title` as a huge h2, `gateway.sub`, and a
giant TransitionLink to `/about` (`gateway.cta` + arrow) wrapped in
`Magnetic`. Background: a quiet local Canvas2D field where hundreds of small
points slowly drift toward a vanishing point behind the CTA (they accelerate
when the CTA is hovered, like a system being pulled inward), fading at the
edges. Clicking runs the global power-cycle transition (TransitionLink does
it).

**SiteFooter**: social links from `socialLinks` (render `Placeholder` styling
when `placeholder: true`, still clickable), "Back to top" (scrollToTarget),
`colophon` in mono, and the two page names from `pages`. Quiet.

### ABOUT `/about`

Page structure (already wired in `src/app/about/page.tsx`):
`StageMount` (z-0, fixed WebGL) → `MathDrift` (z-10, fixed) → `<main>` z-20
with `Opening`, `ChapterBeginning`, `ChapterThinking`, `ChapterBuilding`,
`ChapterRecord`, `ChapterNext` → `AboutHud` (z-40, fixed). Chapters have
**transparent backgrounds** (the film shows through) unless a spec says
otherwise. Every chapter section root carries the id from
`STAGE_SECTIONS` (stageBus.ts); the stage reads them.

Approximate scroll lengths (desktop): opening ~200vh, ch1 ~420vh,
ch2 ~600vh (title + 5 plates), ch3 ~650vh (title + Starscale + Lazybull
climax), ch4 ~450vh, ch5 ~250vh.

#### E. ParticleStage (`about/stage/ParticleStage.tsx` + any new files in `about/stage/`)

One fixed full-screen R3F `<Canvas>` (already wrapped by `StageMount`,
`ssr:false`, aria-hidden). `dpr={[1, tier==="high" ? 1.75 : 1.25]}`,
`gl={{ antialias:false, alpha:false, powerPreference:"high-performance" }}`,
clear colour `#050506`, ACES filmic tone mapping, perspective camera fov ~35.

**Points** (`THREE.Points` + custom `ShaderMaterial`, additive blending,
depthWrite false, soft round sprites, size attenuation, `uPixelRatio`).
N = 26k (high) / 14k (mid) / 7k (low) via `env.tier()`.
Attributes: `aFrom`, `aTo` (vec3 target positions), `aSeed` (vec4 random).
Uniforms: `uTime, uMorph, uPointer, uPulse (vec3: x,y,strength) + pulse time,
uIntensity, uSize, uColorA (paper), uColorB (violet), uAccentMix`.
Vertex: `mix(aFrom, aTo, ease(uMorph))` + curl/simplex noise displacement ×
`sin(π·uMorph)` (particles take organic curved paths between shapes, never
straight lines) + idle drift + pointer repulsion in screen space + pulse
shockwave. ~8–12% of particles (by `aSeed`) tinted violet; alpha varies by
seed and depth (fog). Fragment: soft disc, tiny core.

**Formations** (pure functions → `Float32Array(N*3)`, generated once, index
order chosen so morphs feel coherent):
1. `dust`: a deep volume of drifting dust + a faint ground grid plane of
   points (z-depth for parallax). Opening.
2. `screen`: a 4:3 CRT-like rectangle of points (slightly barrel-curved
   grid, a few rows brighter like scanlines) floating centre. Ch1 start.
3. `lattice`: a modern engineering environment: several floating panel
   planes / a 3D grid of nodes at different depths (like windows of an IDE
   / a server rack seen in perspective). Ch1 end.
4. `surface`: a mathematical height field z = f(x,y) over a 160×(N/160) grid;
   animate in the shader (time-varying wave, slowly morphing between
   sin·cos / saddle / ripple via a uniform). Ch2. Dim (intensity ~0.35) so
   the DOM plates read on top.
5. `blueprint`: points distributed along the outlines of a website wireframe
   (header bar, hero rect, 3 columns, footer) on a plane, slightly tilted.
   Ch3 Starscale.
6. `paths`: Monte Carlo GBM paths in 3D: ~200 paths × (N/200) steps; x = time,
   y = log-price, z = path index spread; drawn left→right as the section
   progresses (a uniform reveals by x). Ch3 Lazybull climax, intensity 1.
7. `distribution`: the paths collapse into the terminal distribution: a
   lognormal histogram/density "skyline" made of points. End of Lazybull.
8. `constellation`: sparse, calm star field; 5 anchor clusters (one per
   achievement) on a slow arc; `stageBus.focus` (0..4) brightens one anchor.
   Ch4, intensity ~0.5, minimal motion (stillness).
9. `network`: an expanding network / galaxy: nodes on a growing spherical
   shell + spiral arms, slowly expanding forever (radius grows with time),
   occasional green "running" twinkles (signal colour, rare). Ch5.

**Scroll mapping.** On ScrollTrigger refresh, read the top/height of each
`STAGE_SECTIONS` element and build keyframes: each section owns a formation
(ch1 owns two: screen→lattice inside its range; lazybull owns
paths→distribution). Convert the current scroll to (fromIndex, toIndex, t).
Morphs happen across section boundaries (last ~25% of one section into the
first ~15% of the next) and inside the two-formation sections. When the
pair changes, swap `aFrom`/`aTo` (copy arrays, `needsUpdate = true`). Smooth
`uMorph` with damping (no snapping). Read scroll via ScrollTrigger / Lenis
(`getLenis()`), never your own scroll listener loop.

**Camera choreography.** Each formation has a camera pose (position, lookAt,
fov). Interpolate poses with the morph. Add pointer parallax (±0.25 units,
damped), a slow "breathing" drift (simplex noise, tiny), and a dolly-in
during the opening. Intensity per section (opening 0.8, ch1 0.9, ch2 0.35,
starscale 0.7, lazybull 1, record 0.5, next 1). Also multiply by
`stageBus.dim`. `stageBus.onPulse` → shockwave. Write normalized pointer to
`stageBus.pointer`.

**Finishing layer.** ACES tone mapping; subtle vignette + grain via a single
custom post `Effect` or just in the points' alpha / CSS (the site already has
a CSS grain overlay). Bloom (`@react-three/postprocessing` `Bloom`
`mipmapBlur`, static props, intensity ~0.6, threshold ~0.2) only on tier
"high". NEVER mutate effect refs per frame (context-loss crash); anything
animated goes through uniforms.

**Perf / fallbacks.** `frameloop="always"` but pause rendering (stop
`invalidate`ing / set `frameloop` to "never" via state) when the page is
hidden. If WebGL is unavailable, render nothing (the void background
remains). Reduced motion: freeze `uTime`, no camera breathing/parallax,
morph snaps per section with a short opacity dip. Dispose geometry/material
on unmount.

#### F. Opening + HUD + MathDrift (`about/Opening.tsx`, `about/AboutHud.tsx`, `about/MathDrift.tsx`)

**Opening** `#opening` (~200vh, the first 100vh pinned/sticky on desktop).
The page's `h1` is the opening statement (`opening.lines`). Choreography on
mount (never blocks: if the user scrolls early, jump the intro timeline to
its end):
- 0.0s void; 0.2s faint grid + axis coordinates fade in (the HUD does the
  axes); particles drift (stage).
- 0.5s line 1 resolves word by word out of blur (`variant="blur"`, words,
  stagger ~0.07, 1.4s each).
- ~1.7s line 2 resolves the same way (slightly larger weight on "understand
  how things worked").
- ~3.2s `opening.tag` ("The story of a builder.") appears below in wide mono
  caps, letter-spacing animating from 0.6em → 0.18em, with a scramble.
- ~4s a minimal scroll hint (`opening.hint` + a 1px line that descends,
  looping slowly). No "SCROLL" shouting.
Scrubbed on scroll (desktop): the statement recedes (scale 1 → 0.86, blur
0 → 10px, opacity → 0, slight y), the tag expands its tracking and fades,
giving the sense the camera flies forward into the particles toward
Chapter 01. Mobile: same intro; scrub becomes simple fade/drift; no pin.

**AboutHud** (fixed, z-40, pointer-events only on its controls, hidden
during the first ~1s of the opening then fades in). Four corners like an
instrument:
- Top-left: (reserved for SiteHeader wordmark, leave space).
- Bottom-left: process line: `status-dot` + `pid 1 · shaurya.negi · running`
  and a session clock `t+00:01:23` (time since page load, updates each second
  via direct DOM write, no React state per second).
- Right edge (desktop): vertical chapter rail: 6 ticks (opening + 5
  chapters, labels from `chapters`), a progress fill (scaleY via
  ScrollTrigger on the whole main), the active chapter's index + label shown
  next to the active tick (scramble on change). Ticks are buttons →
  `scrollToTarget('#id')`.
- Bottom-right: live pointer coordinates in "world units" `x +0.214 y −0.532`
  (quickSetter, mono, dim) + the current chapter `CH 02 / 05`.
- Phone: only a thin top progress bar + the current chapter label at the
  bottom; no coordinates.
Edge ticks: very faint axis ticks along the left and bottom viewport edges
(every 10vh/10vw, numbered −1.0 … 1.0 at a few positions) visible mainly
during the opening (fade to 30% afterwards).

**MathDrift** (fixed, z-10, aria-hidden, pointer-events-none): ~10–14
KaTeX fragments (`<Equation>` keys: euler, gradient, schrodinger, maxwell,
bayes, sorting, integral, matrix, lorenz, newton, entropy, expectation…)
scattered at three depth layers (sizes 14px / 20px / 30px, opacity 0.10 /
0.16 / 0.24, the nearest slightly blurred for depth-of-field). Multi-layer
parallax: each layer translates at a different speed with scroll (whole-page
ScrollTrigger scrub) and with the pointer (lerped, depth-scaled). Each
chapter shows a different subset (fade between sets at chapter boundaries:
opening/ch1 = general, ch2 = math & physics, ch3 = quant (gbm, expectation,
bayes), ch4 = none (stillness), ch5 = a sparse few). Desktop only; phones
get 4 fragments with scroll parallax only. Reduced motion: static, few.

#### G. Chapter 01: The beginning (`about/ChapterBeginning.tsx` + files in `about/beginning/`)

`#ch-beginning`. `<ChapterTitle chapter={chapters[0]}>` with
`beginning.body` as the lead (text-statement for the first paragraph, text-lead
fog for the second). Then the **Evolution** scene: pinned on desktop
(~300vh of scroll, scrub ~0.8). Center: a "device" frame (16:10, ~min(64vw,
1040px) wide) whose contents evolve through 4 stages, driven by one scrubbed
GSAP timeline:
- **t₀ Class 6**: a retro CRT: thick dark bezel (rounded 28px, a tone-stepped
  inner frame), a slightly curved screen (inner border-radius + subtle
  scanlines via repeating-linear-gradient, very low opacity), phosphor text in
  `signal` @ 85% typing `beginning.firstSession` (scrub-driven typing: chars
  revealed by progress), block caret.
- **t₁ Algorithms**: the bezel dissolves (radius → 6px, bezel thins), the
  screen becomes a modern code editor: gutter line numbers, a real short BFS
  or binary-search function in mono with restrained syntax colouring (paper /
  fog / violet-hi for keywords / dim for comments), a cursor moving, and a
  small test panel `✓ passed`.
- **t₂ Starscale**: the editor slides left to become one pane; a browser
  pane appears (address bar, a website wireframe assembling block by block).
- **t₃ Lazybull**: a third and fourth pane fly in from depth (z/scale with
  perspective): a live chart pane (Canvas2D sparkline of synthetic data
  labelled synthetic) and a terminal pane running an illustrative command
  (`$ run simulation --paths 512` → progress bar). The whole environment tilts
  slightly in 3D (rotateX/Y, perspective 1600px) at the end.
Below/beside the device: the **timeline rail** (`beginning.stages`): 4
markers (t₀…t₃) on a horizontal line; a violet progress fill; the active
marker's `label` + `title` + `caption` crossfade (SplitReveal manual or
simple masks). The rail is the timeline, the device is the visual journey.
Mobile: no pin. Four stacked frames (one per stage, each a simplified static
device state that animates its own small entrance), with a vertical rail on
the left (sticky progress). Reduced motion: final environment + full list.

#### H. Chapter 02 shell + Algorithms / Physics / Quant plates (`about/ChapterThinking.tsx`, `about/thinking/*` except the Mathematics and MachineLearning plates)

`#ch-thinking`. `<ChapterTitle chapter={chapters[1]}>` with
`thinking.intro` as lead. Then the **horizontal track** of 5 plates
(`thinking.plates`), desktop: pin the track wrapper and translate it on
`x` by `-(trackWidth - innerWidth)` with `scrub: 1`
(`containerAnimation` for any inner ScrollTriggers). Each plate = 100vw ×
100vh: left 5/12 text (mono `02.N / LABEL`, `statement` as `text-title`,
`body` text-lead fog, the plate's `<Equation>` large (~2rem) in paper, `hint`
in mono dim with a small arrow), right 7/12 the visualization in an
instrument frame (transparent background over the dimmed film; frame ticks;
caption `FIG. 2.N · {figure}`). Track chrome: a progress line along the
bottom with 5 labelled stops + `N / 5` counter. The active plate (by
progress) gets `active=true`; others are paused. Plate text animates in as
its plate centres (use `containerAnimation`). Between plates, the
equation of the outgoing plate "slides" with a slight parallax offset (text
column moves at 0.85× the track speed for depth).
Mobile/tablet (<1024px): no pin; a horizontal swipe carousel (CSS
`overflow-x: auto; scroll-snap-type: x mandatory`), each slide 88vw with text
above the viz (viz ~62vh), dots + `N / 5` indicator, `active` = the slide
mostly in view (IntersectionObserver). Hidden scrollbar, keyboard arrow
buttons.

Plates you build (all Canvas2D, `paused={!active}`):
- **AlgorithmsPlate**: BFS on a square grid (~24px cells): the cursor cell
  is the source; a wavefront floods outward level by level (cells fill with
  intensity by distance: violet at the front, fading to paper 6% behind),
  restarting from the new source when the pointer moves to a new cell
  (throttled). Click/tap toggles a wall cell (walls in fog 30%); the
  wavefront routes around them. A few random walls preset (seeded). Mono
  overlay: `d = 12`, `visited 431`. Idle (no pointer): source wanders slowly.
- **PhysicsPlate**: N-body gravity (~5 bodies + ~600 test particles) with
  semi-implicit Euler / Verlet, softening; a heavy central body; the cursor is
  an additional attracting mass (stronger while pressed); particles leave
  short fading trails (draw with low-alpha fill each frame or per-particle
  tail buffers). Keep ≤ 2ms per frame.
- **QuantPlate**: Galton board: rows of pegs (triangle), balls dropping with a
  per-row 50/50 deflection (animated path, slight bounce easing), stacking
  into bins below; the bins' histogram converges to a bell curve; overlay the
  normal density curve (violet) and the binomial equation is in the text
  column. Click: release a burst of 40 balls. Mono overlay: `n = 1,024`,
  `μ ≈ …, σ ≈ …` (computed from the actual bins).

#### I. Mathematics + Machine-learning plates (`about/thinking/plates/MathematicsPlate.tsx`, `about/thinking/plates/MachineLearningPlate.tsx`)

Contract: `src/components/about/thinking/types.ts`. Canvas2D, `paused={!active}`.
- **MathematicsPlate**: a 3D wireframe surface z = f(x,y) on a ~36×36 grid,
  rendered with manual perspective projection (no WebGL). Lines coloured by
  height (paper → violet at peaks, alpha by depth). It morphs continuously
  between four functions every ~4s (sin x·cos y → x²−y² saddle → Gaussian
  bump → sin r / r ripple) with eased interpolation, and the current function
  name/equation is indicated in a small mono legend inside the figure
  (`z = sin x cos y` etc.; use the `surface*` equation keys with
  `<Equation>` overlaid as DOM, crossfading). Drag rotates (yaw/pitch with
  inertia); idle slow auto-rotation. Hover shows a probe: the (x, y, z) at the
  nearest grid vertex, with a dropped line to the base plane.
- **MachineLearningPlate**: k-nearest-neighbours classifier on ~90 seeded 2D
  points in 3 clusters/classes (distinguish classes by marker shape: dot,
  ring, square; and by tone: paper, fog, violet). Background: a coarse
  decision-region raster (cells ~10px, computed incrementally / cached, very
  low alpha per class tone). The cursor is the query point: lines draw to its
  k nearest neighbours (violet), the predicted class label appears in mono
  (`ŷ = class B · votes 3/5`). Controls: k = 1 / 3 / 5 / 9 as real
  `<button>`s inside the figure (top-right). Changing k recomputes the
  regions with a sweeping reveal. Click adds a point of the predicted class
  (max +40). Idle: the query point orbits slowly.

#### J. Chapter 03: Building things (`about/ChapterBuilding.tsx` + files in `about/building/`)

`#ch-building` wrapper containing: `<ChapterTitle chapter={chapters[2]}>` with
`building.intro`, then two sub-sections with ids `ch-starscale` and
`ch-lazybull` (the stage reads them; keep both ids exactly).

**`#ch-starscale`** (~220vh). Desktop: text left (eyebrow `Before` mono,
name in `text-display`, kind in mono, body), right: a **blueprint** scene in
SVG: a website wireframe that draws itself with DrawSVG as you scroll
(outer frame → header → hero → columns → footer), dimension callouts
appearing, then fills to a tone-stepped "design" state; below it the
`pipeline` (Brief → Wireframe → Design → Build → Ship) as a horizontal row of
nodes connected by a line, nodes lighting up in sequence with scroll; the
`placeholder` line rendered with `<Placeholder>`. Stillness after: the
completed blueprint holds.

**`#ch-lazybull`** (~400vh, pinned on desktop): the visual climax; the
stage renders Monte Carlo paths → distribution behind. DOM layers (scrubbed
timeline, ~3 phases):
1. *Title*: `building.lazybull.eyebrow` with `status-dot`; the name
   "Lazybull Quant Master" huge (`text-hero`), its weight animating
   300 → 700 with scroll and letter-spacing tightening; `kind` in mono;
   `lead` statement.
2. *System*: an SVG system diagram of `building.lazybull.system` (6 nodes in
   a loop or left→right pipeline with a feedback edge from Learning back to
   Strategy). Edges draw (DrawSVG); small pulses travel along edges
   (MotionPath, looping slowly while visible); each node's `note` appears in
   mono under it. `body` paragraphs alongside. `<Equation name="gbm" />`
   large.
3. *Insight*: `building.lazybull.insight` as a big statement (blur
   variant), then `disclaimer` in mono dim. Call `stageBus.pulse(0.7)` once
   when the insight lands.
Mobile: no pin; the three phases stack with their own entrances.

#### K. Chapter 04 + Chapter 05 (`about/ChapterRecord.tsx`, `about/ChapterNext.tsx` + files in `about/record/`, `about/next/`)

**`#ch-record`** (~450vh). `<ChapterTitle chapter={chapters[3]}>` with
`record.intro`. Then a sticky split (desktop): left (lg:6/12) a sticky
full-height column showing the active achievement's `metric` enormous
(~24vw, Host Grotesk weight 300 → 600 as it becomes active), swapping
between items with a vertical mask/odometer transition (old glyph slides up
and out of a mask while the new one rises in); under it the active
`category` in mono and `N / 5`. Right (lg:6/12): the 5 items scroll past, each
~80vh: `title` (text-title), `context` (mono), `detail` (lead fog). Set
`stageBus.focus = i` for the active item (and -1 when leaving the chapter).
1600 uses `Counter`. Calm motion: this chapter is the "stillness" after the
Lazybull climax. Mobile: each item stacked with its metric large above it.

**`#ch-next`** (~250vh, last). `<ChapterTitle chapter={chapters[4]}>` is
NOT used here (the finale needs its own staging): show the mono chapter
label line (`Chapter 05` + rule + `What's next?`, same styling as
ChapterTitle) and render the `h2` as the statement itself. `next.lines[0]` then `next.lines[1]` revealed word by word
with scroll (scrubbed opacity/blur per word: words start at 12% opacity and
light up as you scroll, like a sentence being executed). Then
`next.finale` ("The system is still running.") enormous across the width,
mono-ish wide caps or Host Grotesk 600, letters booting up one by one
(scramble), `status-dot` beside it, and call `stageBus.pulse(1)` when it
lands (the network formation expands behind). Then **Open a connection**
(`next.connect`): the three `socialLinks` as huge `Magnetic` links (Host
Grotesk, text-title) with arrow glyphs; hover draws an underline and shifts
the arrow; placeholders visibly marked. Final strip (footer of the page):
`pid 1 · shaurya.negi · status: running`, the session uptime (shared idea
with the HUD, own DOM), a TransitionLink "← {next.back}" to `/`, and the
`colophon`. End on stillness with the network slowly expanding.

---

## 6. Definition of done (every task)

- [ ] Uses only content from `src/content/*`; no invented facts.
- [ ] Desktop 1440×900, laptop 1280×800, tablet 820×1180, phone 390×844 and
      360×740 all work: no overflow, no overlaps, readable type.
- [ ] Reduced motion path renders final, readable states.
- [ ] Touch works (tap instead of hover; no hover-only information).
- [ ] No React state updates per frame; listeners and GSAP cleaned up.
- [ ] `npx tsc --noEmit -p .` clean; `npx eslint <your files>` clean.
- [ ] No new dependencies; only your owned files changed.

---

## 7. Film language (the cinematic layer of `/about`)

`/about` is staged as an interactive documentary. One spatial idea carries it:
**the camera keeps going down a layer.** Things ahead of us come toward the
lens and pass; we never drift sideways without depth. The ending is the one
deliberate inversion: the camera pulls back and the system is seen whole.

Everything below is driven through `src/components/about/stage/stageBus.ts`,
plain mutable values that the film and the fixed layers read each frame
(never React state):

| Field | Written by | Read by | Meaning |
|---|---|---|---|
| `warp` 0..1 | `ChapterTitle` (slate fly-through) | StageEngine | camera lunges forward on a widening lens (a dolly zoom), the field streaks outward |
| `plate` 0..4 | Chapter 02 plate track | StageEngine | which plate's mathematics the surface takes; fractional while the track travels |
| `preview` -1 or formation | `ChapterIndex` | StageEngine | hold the film on a formation regardless of scroll |
| `matte` 0..1 | Opening, Lazybull insight, finale | `Letterbox` | target for the cinema bars |
| `particles` | StageEngine | end credits | live particle count on this device |
| `trail` 0..1 | StageEngine | TrailEffect, Score | how open the shutter is (how much the film is moving) |
| `cinema` 0/1 | PlayMode | `Letterbox` | the page is playing itself: bars closed throughout |
| `dim`, `focus`, `pulse()` | chapters | StageEngine | as before |

- **The lens** (shader `uLens`, per formation): the film has depth of field.
  Whatever sits off the focal plane opens into a soft bokeh disc and dims as
  its light spreads; deep volumes (dust, the constellation) get the full
  lens, flat drawings that must read (blueprint, paths, distribution) stay
  sharp edge to edge. A moving cursor drags the field along its path and
  leaves a swirl (`uPointerVel`).
- **Trails** (`stage/TrailEffect.ts`, high tier): a feedback effect,
  `trail = max(frame, trail x decay)`. A still picture is unchanged; only what
  moves leaves light behind it. The stage opens the shutter
  (`stageBus.trail`) while the film is in flight (a morph, a fly-through, the
  ignition, the plate track travelling) and closes it at rest.
- **Title card** (formation `title`, second in the film): after the opening
  sentence has passed the lens, the dust condenses into the title, set in the
  page's own display face and sampled into points, holds, and becomes the CRT
  of Chapter 01. Phones get 60svh of film for it.
- **Play** (`PlayMode.tsx`): the page can play itself. It travels from the
  reader's position to the end on a pace table (about 3 min 40 s in all) with
  the letterbox closed (`stageBus.cinema`) and a slate in the top bar. Any
  intent to steer (wheel, touch, key, click, Esc) gives the scroll back at
  once. Not offered under reduced motion.
- **Score** (`Score.tsx`): the film's sound, synthesised live with the Web
  Audio API (no audio files) and off until asked for. A chord per chapter,
  the filter opening while the film is in flight, noise rising with a
  fly-through, a low hit on each shockwave, a tick per plate.
- **Ignition** (StageEngine `uBoot`): when the page is first seen (after the
  route transition has opened) every particle unfolds from one point, nearest
  first, fast out and a long settle, while the opening statement resolves.
- **Opening** (`Opening.tsx`): the page opens letterboxed. On the first scroll
  the bars open and the sentence comes toward the lens: every word scales
  about the screen's vanishing point at its own rate, so it breaks apart in
  depth as we pass through it.
- **Slates** (`ChapterTitle.tsx` + `slate/numeral.ts`): each chapter opens on a
  slate with a giant outlined numeral echoed into depth (canvas, 1px
  hairlines; a layer's scale is its depth and its alpha follows `k^3.2`). On
  desktop the slate holds for ~70vh (CSS sticky: the root is `min-h-[170svh]`)
  while the camera goes through the zero of the numeral, the title's lines
  pass one after another and the film lunges with it. It releases on an empty
  frame. Below 1024px there is no hold. Reduced motion: static.
- **Chapter 02**: the film's surface is drawn as the plate in view: a lattice
  with a BFS diamond wavefront (plan view), `z = f(x, y)`, a gravity well as a
  polar grid with Keplerian rotation, class-density contours with the decision
  boundary lit, nested normal-density profiles. It recedes while a plate is
  read and comes forward while the track travels, so one mathematics turning
  into the next is the transition.
- **Letterbox** (`Letterbox.tsx`, desktop only, z-30, bars
  `clamp(3rem, 8.5vh, 6rem)`): closed for the opening, the Lazybull insight
  and from the finale to the end. The HUD's readouts sit inside the bars, like
  timecode in a monitor's matte. Compose closed frames between the bars.
- **Index** (`ChapterIndex.tsx`, opened from the header): a modal list of the
  six stops. The chapters step back and the film itself reorganises into the
  highlighted chapter's formation. Enter jumps there while the page is still
  hidden. Fully keyboard-operable; page and HUD are inert while it is open.
- **Ending**: through Chapter 05 the camera rises and withdraws while the
  network expands; the finale line holds still, then end credits (every line
  a fact about the page itself) and the process strip, still running.

Rules for anything added later: sticky, never GSAP pins (pins caused a 2.07
layout-shift score); clip any element whose children scale
(`overflow-clip`, or the scaled overflow becomes horizontal scroll); a sticky
box only travels inside its parent's content box (give the parent height,
not padding); edits to `globals.css` need a dev-server restart to be served.


#!/usr/bin/env node
/**
 * Scroll-performance probe for the running dev server (or `next start`).
 * Real GPU (ANGLE/Metal) headless Chrome; scrolls the page top → bottom like
 * a user (wheel events on desktop so Lenis engages, stepped native scroll on
 * touch), and reports:
 *   - frame-time percentiles overall and per section (#id under the viewport
 *     centre), share of frames over 20ms / 33ms
 *   - long tasks (count, total, worst), CLS, LCP
 *   - CDP metrics deltas: layouts, style recalcs, script / task time, heap
 *
 *   node scripts/perf-probe.mjs --path /about [--w 1440 --h 900] [--mobile]
 *        [--reduced] [--duration 30000] [--settle 4000] [--out file.json]
 *        [--base http://localhost:3210] [--swiftshader] [--uncapped]
 *
 * Dev-mode numbers are pessimistic (React dev build + HMR); compare runs
 * against each other, and re-run against `next start` for absolute numbers.
 */
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  if (i === -1) return d;
  const v = args[i + 1];
  return v === undefined || v.startsWith("--") ? true : v;
};
const BASE = opt("base", "http://localhost:3210");
const PATH = opt("path", "/");
const W = parseInt(opt("w", "1440"), 10);
const H = parseInt(opt("h", "900"), 10);
const MOBILE = !!opt("mobile", false);
const REDUCED = !!opt("reduced", false);
const DURATION = parseInt(opt("duration", "30000"), 10);
const SETTLE = parseInt(opt("settle", PATH === "/about" ? "4500" : "2500"), 10);
const OUT = opt("out", null);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    "--hide-scrollbars",
    "--ignore-gpu-blocklist",
    ...(opt("swiftshader", false) ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=metal"]),
    // --uncapped: no vsync and no frame-rate limit, so frame times show what a
    // frame actually costs. Use it when the browser itself is throttled (on
    // battery Chrome's energy saver caps everything, even about:blank, at 30fps).
    ...(opt("uncapped", false) ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : []),
  ],
  defaultViewport: { width: W, height: H, deviceScaleFactor: MOBILE ? 2 : 1, isMobile: MOBILE, hasTouch: MOBILE },
});

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const r1 = (n) => Math.round(n * 10) / 10;

const errors = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`[console.error] ${m.text()}`));
  if (REDUCED) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);

  await page.evaluateOnNewDocument(() => {
    const P = (window.__perf = { long: [], cls: 0, lcp: 0, frames: [], sampling: false });
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => P.long.push({ t: e.startTime, d: e.duration, y: window.scrollY })))
        .observe({ type: "longtask", buffered: true });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) P.cls += e.value; }))
        .observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((l) => { const e = l.getEntries().at(-1); if (e) P.lcp = e.startTime; })
        .observe({ type: "largest-contentful-paint", buffered: true });
    } catch {}
    let last = 0;
    const tick = (t) => {
      if (P.sampling) {
        if (last) {
          const cy = window.innerHeight / 2;
          let sec = "";
          for (const el of document.querySelectorAll("main section[id], main > *[id], footer")) {
            const r = el.getBoundingClientRect();
            if (r.top <= cy && r.bottom >= cy) sec = el.id || el.tagName.toLowerCase();
          }
          P.frames.push([t - last, window.scrollY, sec]);
        }
        last = t;
      } else last = 0;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const cdp = await page.createCDPSession();
  await cdp.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

  await page.goto(BASE + PATH, { waitUntil: "networkidle2", timeout: 120000 });
  await new Promise((r) => setTimeout(r, SETTLE));
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
    return gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : "none";
  });

  const m0 = await metrics();
  const total = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  await page.evaluate(() => { window.__perf.sampling = true; window.__perf.long = []; });
  const t0 = Date.now();
  if (!MOBILE) {
    await page.mouse.move(W / 2, H / 2);
    // Wheel events paced by wall clock: each event carries the distance that
    // should have been covered since the last one, so CDP round-trip latency
    // can't stretch the run. Lenis smooths the deltas like a real trackpad.
    let sent = 0;
    for (let i = 0; ; i++) {
      const target = Math.min(1, (Date.now() - t0) / DURATION) * total * 1.04;
      const dy = target - sent;
      if (dy > 0) {
        await page.mouse.wheel({ deltaY: dy });
        sent += dy;
      } else await new Promise((r) => setTimeout(r, 8));
      if (sent >= total * 1.04) break;
      if (i % 20 === 0 && (await page.evaluate(() => window.scrollY)) >= total - 2) break;
    }
  } else {
    const steps = Math.max(1, Math.round(DURATION / 33));
    for (let i = 1; i <= steps; i++) {
      await page.evaluate((v) => window.scrollTo(0, v), (total * i) / steps);
      const due = t0 + i * 33 - Date.now();
      if (due > 0) await new Promise((r) => setTimeout(r, due));
    }
  }
  await new Promise((r) => setTimeout(r, 1500));
  const elapsed = Date.now() - t0;
  const P = await page.evaluate(() => { window.__perf.sampling = false; return window.__perf; });
  const m1 = await metrics();
  const finalY = await page.evaluate(() => window.scrollY);

  const dts = P.frames.map((f) => f[0]);
  const bySec = {};
  for (const [dt, , s] of P.frames) (bySec[s || "(none)"] ||= []).push(dt);
  const secStats = Object.fromEntries(
    Object.entries(bySec).map(([k, v]) => [k, { frames: v.length, p50: r1(pct(v, 50)), p95: r1(pct(v, 95)), p99: r1(pct(v, 99)), over20: `${r1((100 * v.filter((d) => d > 20).length) / v.length)}%` }]),
  );
  const d = (k) => r1((m1[k] ?? 0) - (m0[k] ?? 0));
  const report = {
    path: PATH, viewport: `${W}x${H}${MOBILE ? " mobile" : ""}${REDUCED ? " reduced" : ""}`, renderer,
    scrolled: `${Math.round(finalY)} / ${Math.round(total)} px in ${elapsed} ms`,
    frames: {
      count: dts.length, fps: r1((dts.length / elapsed) * 1000),
      p50: r1(pct(dts, 50)), p95: r1(pct(dts, 95)), p99: r1(pct(dts, 99)), max: r1(Math.max(0, ...dts)),
      over20: `${r1((100 * dts.filter((x) => x > 20).length) / Math.max(1, dts.length))}%`,
      over33: `${r1((100 * dts.filter((x) => x > 33.4).length) / Math.max(1, dts.length))}%`,
    },
    perSection: secStats,
    longTasks: { count: P.long.length, totalMs: r1(P.long.reduce((a, b) => a + b.d, 0)), worstMs: r1(Math.max(0, ...P.long.map((l) => l.d))) },
    cls: Math.round(P.cls * 1000) / 1000, lcpMs: Math.round(P.lcp),
    cdpDelta: { layouts: d("LayoutCount"), styleRecalcs: d("RecalcStyleCount"), layoutMs: r1(d("LayoutDuration") * 1000), styleMs: r1(d("RecalcStyleDuration") * 1000), scriptMs: r1(d("ScriptDuration") * 1000), taskMs: r1(d("TaskDuration") * 1000) },
    heapMB: r1((m1.JSHeapUsedSize ?? 0) / 1048576),
    errors: [...new Set(errors)],
  };
  const json = JSON.stringify(report, null, 2);
  if (OUT) fs.writeFileSync(OUT, json);
  process.stdout.write(json + "\n");
} finally {
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
  process.exit(0);
}

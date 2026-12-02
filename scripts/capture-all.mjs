#!/usr/bin/env node
/**
 * Capture a full review set of screenshots for both pages at several
 * viewports, plus console errors / overflow per viewport. One browser per
 * viewport; scrolls like a user so scrubbed and once-triggers fire.
 *
 *   node scripts/capture-all.mjs --out /abs/dir [--only desktop,phone] [--reduced]
 *
 * Writes <out>/<viewport>/<page>-<label>.png and <out>/report.json
 */
import fs from "node:fs";
import pathLib from "node:path";
import puppeteer from "puppeteer-core";

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  if (i === -1) return d;
  const v = args[i + 1];
  return v === undefined || v.startsWith("--") ? true : v;
};
const OUT = opt("out", "/tmp/review");
const BASE = opt("base", "http://localhost:3210");
const ONLY = opt("only", null);
const REDUCED = !!opt("reduced", false);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const VIEWPORTS = [
  { name: "desktop", w: 1440, h: 900, mobile: false },
  { name: "laptop", w: 1280, h: 800, mobile: false },
  { name: "tablet", w: 820, h: 1180, mobile: true },
  { name: "phone", w: 390, h: 844, mobile: true },
  { name: "small", w: 360, h: 740, mobile: true },
].filter((v) => !ONLY || String(ONLY).split(",").includes(v.name));

// [selector, fractions through the element's scrollable range]
const PLAN = {
  "/": [
    ["#top", [0]],
    ["#stack", [0, 0.6]],
    ["#work", [0, 0.35, 0.7]],
    ["#record", [0, 0.6]],
    ["#about-gate", [0, 1]],
  ],
  "/about": [
    ["#opening", [0, 0.5]],
    ["#ch-beginning", [0, 0.3, 0.5, 0.7, 0.95]],
    ["#ch-thinking", [0, 0.25, 0.4, 0.55, 0.7, 0.85, 0.97]],
    ["#ch-starscale", [0, 0.5, 0.9]],
    ["#ch-evolution", [0.2, 0.45, 0.7, 0.92]],
    ["#ch-lazybull", [0, 0.25, 0.5, 0.75, 0.95]],
    ["#ch-record", [0, 0.3, 0.6, 0.9]],
    ["#ch-next", [0, 0.2, 0.4, 0.6, 0.8, 1]],
  ],
};

fs.mkdirSync(OUT, { recursive: true });
const report = {};

for (const vp of VIEWPORTS) {
  const dir = pathLib.join(OUT, vp.name);
  fs.mkdirSync(dir, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      "--hide-scrollbars",
      "--ignore-gpu-blocklist",
      ...(opt("swiftshader", false) ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=metal"]),
    ],
    defaultViewport: { width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile },
  });
  report[vp.name] = {};
  for (const [path, targets] of Object.entries(PLAN)) {
    const errors = [];
    const page = await browser.newPage();
    page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`[console.error] ${m.text()}`);
    });
    if (REDUCED) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    try {
      await page.goto(BASE + path, { waitUntil: "networkidle2", timeout: 120000 });
      await new Promise((r) => setTimeout(r, path === "/about" ? 4500 : 2500));
      const pageSlug = path === "/" ? "home" : path.replace(/\//g, "");
      for (const [sel, fracs] of targets) {
        for (const f of fracs) {
          const y = await page.evaluate(
            (s, fr) => {
              const el = document.querySelector(s);
              if (!el) return null;
              const top = el.getBoundingClientRect().top + window.scrollY;
              const range = Math.max(0, el.offsetHeight - window.innerHeight);
              return top + range * fr;
            },
            sel,
            f,
          );
          if (y == null) {
            errors.push(`[capture] missing ${sel}`);
            continue;
          }
          const cur = await page.evaluate(() => window.scrollY);
          const steps = Math.max(1, Math.ceil(Math.abs(y - cur) / 450));
          for (let i = 1; i <= steps; i++) {
            await page.evaluate((v) => window.scrollTo(0, v), cur + ((y - cur) * i) / steps);
            await new Promise((r) => setTimeout(r, 50));
          }
          await new Promise((r) => setTimeout(r, path === "/about" ? 1600 : 1100));
          const label = `${sel.replace("#", "")}-${String(Math.round(f * 100)).padStart(3, "0")}`;
          await page.screenshot({ path: pathLib.join(dir, `${pageSlug}-${label}.png`) });
        }
      }
      const dims = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
        sh: document.documentElement.scrollHeight,
      }));
      if (dims.sw > dims.cw + 1) errors.push(`[layout] horizontal overflow ${dims.sw} > ${dims.cw}`);
      report[vp.name][path] = { height: dims.sh, errors: [...new Set(errors)] };
    } catch (e) {
      report[vp.name][path] = { error: e.message, errors };
    }
    await page.close();
  }
  await browser.close();
  console.log(`captured ${vp.name}`);
}

fs.writeFileSync(pathLib.join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

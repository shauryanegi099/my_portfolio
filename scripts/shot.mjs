#!/usr/bin/env node
/**
 * Headless screenshot + console-error probe for the running dev server.
 * Uses the locally installed Google Chrome via puppeteer-core (no download).
 *
 * Usage (quote the project path, it contains spaces):
 *   node scripts/shot.mjs --path /about --target "#ch-thinking" --at 0.4 \
 *        --w 1440 --h 900 --out /tmp/shot.png [--wait 1500] [--mobile]
 *        [--reduced] [--y 2400] [--hover 720,400] [--click 720,400]
 *        [--shots 0,0.25,0.5,0.75,1]   (multiple positions through target)
 *        [--dpr 2] [--swiftshader]
 *
 * --target + --at  : scroll so that `at` (0..1) of the target's scrollable
 *                    range has passed (0 = target top at viewport top).
 * --shots          : several positions through the target; writes
 *                    <out>-0.png, <out>-1.png ...
 * Scrolls in steps (like a user) so scrubbed / once-triggers fire naturally.
 * Prints page errors + console errors at the end (exit code 0 regardless).
 */
import puppeteer from "puppeteer-core";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = args[i + 1];
  return v === undefined || v.startsWith("--") ? true : v;
};

const base = opt("base", "http://localhost:3210");
const path = opt("path", "/");
const w = parseInt(opt("w", "1440"), 10);
const h = parseInt(opt("h", "900"), 10);
const out = opt("out", "/tmp/shot.png");
const wait = parseInt(opt("wait", "1500"), 10);
const mobile = !!opt("mobile", false);
const reduced = !!opt("reduced", false);
const target = opt("target", null);
const at = parseFloat(opt("at", "0"));
const absY = opt("y", null);
const hover = opt("hover", null);
const click = opt("click", null);
const shots = opt("shots", null);
const dpr = opt("dpr", null);

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// WebGL backend: the real GPU through ANGLE/Metal by default (fast, and what
// visitors actually see); --swiftshader forces the CPU software renderer.
const swiftshader = !!opt("swiftshader", false);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    ...(swiftshader ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=metal"]),
    "--ignore-gpu-blocklist",
  ],
  defaultViewport: {
    width: w,
    height: h,
    deviceScaleFactor: dpr ? parseFloat(dpr) : mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
  },
});

const errors = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") errors.push(`[console.${m.type()}] ${m.text()}`);
  });
  if (reduced) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  if (mobile) {
    await page.setUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
  }
  await page.goto(base + path, { waitUntil: "networkidle2", timeout: 90000 });
  await new Promise((r) => setTimeout(r, wait));

  const scrollToY = async (y) => {
    // step like a user so ScrollTrigger callbacks fire in order
    const cur = await page.evaluate(() => window.scrollY);
    const steps = Math.max(1, Math.ceil(Math.abs(y - cur) / 500));
    for (let i = 1; i <= steps; i++) {
      const yy = cur + ((y - cur) * i) / steps;
      await page.evaluate((v) => window.scrollTo(0, v), yy);
      await new Promise((r) => setTimeout(r, 60));
    }
    await new Promise((r) => setTimeout(r, 900));
  };

  const targetY = async (frac) =>
    page.evaluate(
      (sel, f) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const top = r.top + window.scrollY;
        const range = Math.max(0, el.offsetHeight - window.innerHeight);
        return top + range * f;
      },
      target,
      frac,
    );

  const doPointer = async () => {
    if (hover) {
      const [x, y] = hover.split(",").map(Number);
      await page.mouse.move(x, y, { steps: 8 });
      await new Promise((r) => setTimeout(r, 700));
    }
    if (click) {
      const [x, y] = click.split(",").map(Number);
      await page.mouse.click(x, y);
      await new Promise((r) => setTimeout(r, 900));
    }
  };

  if (shots && target) {
    const list = String(shots).split(",").map(Number);
    for (let i = 0; i < list.length; i++) {
      const y = await targetY(list[i]);
      if (y == null) {
        errors.push(`[shot] target ${target} not found`);
        break;
      }
      await scrollToY(y);
      await doPointer();
      const file = out.replace(/\.png$/, `-${i}.png`);
      await page.screenshot({ path: file });
      console.log(`wrote ${file} (y=${Math.round(y)})`);
    }
  } else {
    if (target) {
      const y = await targetY(at);
      if (y == null) errors.push(`[shot] target ${target} not found`);
      else await scrollToY(y);
    } else if (absY) {
      await scrollToY(parseFloat(absY));
    }
    await doPointer();
    await page.screenshot({ path: out });
    console.log(`wrote ${out}`);
  }

  const dims = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    scrollH: document.documentElement.scrollHeight,
  }));
  if (dims.scrollW > dims.clientW + 1) errors.push(`[layout] horizontal overflow: scrollWidth ${dims.scrollW} > ${dims.clientW}`);
  console.log(`page height ${dims.scrollH}px`);
} catch (e) {
  errors.push(`[script] ${e.message}`);
} finally {
  await browser.close();
}

if (errors.length) {
  console.log("---- errors / warnings ----");
  for (const e of [...new Set(errors)].slice(0, 40)) console.log(e);
} else {
  console.log("no console errors");
}

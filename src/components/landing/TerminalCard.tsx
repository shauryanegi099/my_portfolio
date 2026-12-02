"use client";

/**
 * <TerminalCard> — the hero's terminal accent. Types `hero.terminal` once:
 * the prompt waits with a blinking caret, each command is typed character by
 * character behind a solid caret, its output prints on "enter", ~0.6s pass,
 * the next prompt appears. Then the caret idles. Total ≈ 4.5s.
 *
 * Typing starts when the card is on screen (desktop: right after the headline
 * lands; phones: when scrolled to). All writes are direct DOM writes on the
 * shared GSAP clock: no React state.
 *
 * Then it is live: a real prompt takes over (hero/shell.ts) and answers
 * help, whoami, ls, cd, skills, projects, record, contact, open, play, clear
 * from the site's own content. ↑ ↓ recall history; Tab completes (only when
 * there is something to complete, so an empty prompt still tabs onwards).
 *
 * a11y: the animated screen is aria-hidden; a visually hidden <dl> carries the
 * full transcript. The live part is a labelled input and a polite log.
 * Reduced motion: the final transcript and the prompt, at once. No JS: the
 * transcript only.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { hero } from "@/content/landing";
import { usePrefersReducedMotion } from "@/lib/hooks";
import { scrollToTarget } from "@/components/system/SmoothScroll";
import { usePageTransition } from "@/components/system/PageTransition";
import { complete, run, type Line, type Tone } from "./hero/shell";

const TONE: Record<Tone, string> = {
  cmd: "text-paper",
  out: "text-fog",
  dim: "text-mute",
  ok: "text-signal/90",
  err: "text-violet-hi",
};

const STEPS = hero.terminal;

export default function TerminalCard({
  className = "",
  delay = 1.35,
}: {
  className?: string;
  /** Minimum seconds after mount before typing starts (lets the headline land first). */
  delay?: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reduced = usePrefersReducedMotion();
  const { navigate } = usePageTransition();
  const [introDone, setIntroDone] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const history = useRef<string[]>([]);
  const cursor = useRef(-1);
  const live = introDone || reduced;

  // keep the newest output in view
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const submit = (value: string) => {
    const res = run(value);
    if (value.trim()) {
      history.current.push(value);
      cursor.current = history.current.length;
    }
    const echo: Line = { tone: "cmd", text: value };
    if (res.action?.type === "clear") {
      setLines([]);
      return;
    }
    setLines((prev) => [...prev, echo, ...res.lines].slice(-60));
    const a = res.action;
    if (!a) return;
    if (a.type === "scroll") scrollToTarget(a.target, { duration: 1.6 });
    else if (a.type === "nav") window.setTimeout(() => navigate(a.href), 260);
    else if (a.type === "open") {
      if (a.href.startsWith("mailto:")) window.location.href = a.href;
      else window.open(a.href, "_blank", "noopener,noreferrer");
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    if (e.key === "Enter") {
      e.preventDefault();
      submit(el.value);
      el.value = "";
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const h = history.current;
      if (!h.length) return;
      e.preventDefault();
      cursor.current = Math.min(h.length, Math.max(0, cursor.current + (e.key === "ArrowUp" ? -1 : 1)));
      el.value = h[cursor.current] ?? "";
    } else if (e.key === "Tab" && el.value.trim() && !e.shiftKey) {
      const next = complete(el.value);
      if (next !== el.value) {
        e.preventDefault();
        el.value = next;
      }
    }
  };

  useGSAP(
    (_ctx, contextSafe) => {
      const el = root.current;
      const screen = el?.querySelector<HTMLElement>("[data-screen]");
      const caret = el?.querySelector<HTMLElement>("[data-caret]");
      if (!el || !screen || !caret || !contextSafe) return;

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        screen.setAttribute("data-revealed", "");
        return;
      }

      const cmdRows = gsap.utils.toArray<HTMLElement>("[data-cmd]", screen);
      const outRows = gsap.utils.toArray<HTMLElement>("[data-out]", screen);
      const idleRow = screen.querySelector<HTMLElement>("[data-idle]");
      if (!idleRow || cmdRows.length !== STEPS.length) return;

      const parts = cmdRows.map((row) => ({
        row,
        typed: row.querySelector<HTMLElement>("[data-typed]")!,
        rest: row.querySelector<HTMLElement>("[data-rest]")!,
      }));

      const solid = (on: boolean) => {
        caret.style.animation = on ? "none" : "";
        caret.style.opacity = on ? "1" : "";
      };

      // Park: empty screen, first prompt waiting with a blinking caret.
      gsap.set([...cmdRows, ...outRows, idleRow], { autoAlpha: 0 });
      parts.forEach(({ typed, rest }, i) => {
        typed.textContent = "";
        rest.textContent = STEPS[i].cmd;
      });
      gsap.set(cmdRows[0], { autoAlpha: 1 });
      parts[0].row.insertBefore(caret, parts[0].rest);
      screen.setAttribute("data-revealed", "");

      const mountedAt = performance.now();

      const play = contextSafe(() => {
        const elapsed = (performance.now() - mountedAt) / 1000;
        // seeded jitter: a human rhythm, identical on every visit
        let seed = 1931;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

        const tl = gsap.timeline({ delay: Math.max(0.35, delay - elapsed) });
        let at = 0;
        STEPS.forEach((step, i) => {
          const { row, typed, rest } = parts[i];
          tl.call(
            () => {
              gsap.set(row, { autoAlpha: 1 });
              row.insertBefore(caret, rest);
              solid(true);
            },
            undefined,
            at,
          );
          at += 0.12;
          for (let c = 1; c <= step.cmd.length; c++) {
            at += 0.045 + rnd() * 0.055;
            tl.call(
              () => {
                typed.textContent = step.cmd.slice(0, c);
                rest.textContent = step.cmd.slice(c);
              },
              undefined,
              at,
            );
          }
          // "enter": the output prints, the next prompt waits ~0.6s
          at += 0.3;
          const next = i + 1 < STEPS.length ? parts[i + 1] : null;
          tl.call(
            () => {
              gsap.set(outRows[i], { autoAlpha: 1 });
              if (next) {
                gsap.set(next.row, { autoAlpha: 1 });
                next.row.insertBefore(caret, next.rest);
              } else {
                gsap.set(idleRow, { autoAlpha: 1 });
                idleRow.appendChild(caret);
              }
              solid(false);
            },
            undefined,
            at,
          );
          at += 0.62;
        });
        // the transcript is done: the prompt is yours
        tl.call(() => setIntroDone(true), undefined, at - 0.3);
      });

      ScrollTrigger.create({ trigger: el, start: "top 92%", once: true, onEnter: () => play() });
    },
    { scope: root },
  );

  return (
    <div
      ref={root}
      role="group"
      aria-label="Terminal"
      data-live={live ? "" : undefined}
      className={`border border-line bg-panel transition-colors duration-300 focus-within:border-line-strong data-[live]:[&_[data-idle]]:hidden ${className}`}
    >
      {/* title bar */}
      <div aria-hidden="true" className="flex h-7 items-center gap-1.5 border-b border-line px-3.5">
        <span className="size-1.5 border border-line-strong" />
        <span className="size-1.5 border border-line-strong" />
        <span className="size-1.5 border border-line-strong" />
        <span className="ml-3 font-mono text-meta tracking-normal text-dim">~/shaurya</span>
      </div>

      {/* full transcript for assistive tech */}
      <dl className="sr-only">
        {STEPS.map((s) => (
          <div key={s.cmd}>
            <dt>{s.cmd}</dt>
            <dd>{s.out}</dd>
          </div>
        ))}
      </dl>

      {/* the screen that types */}
      <div aria-hidden="true" data-screen="" data-reveal="" className="mono-text px-3.5 pb-3.5 pt-3 md:px-4">
        {STEPS.map((s, i) => (
          <div key={s.cmd} className={i > 0 ? "mt-1.5" : undefined}>
            <p data-cmd="" className="text-paper">
              <span className="select-none text-dim">$ </span>
              <span data-typed="">{s.cmd}</span>
              <span data-rest="" className="invisible" />
            </p>
            <p data-out="" className={s.cmd === "status" ? "text-signal/90" : "text-mute"}>
              {s.out}
            </p>
          </div>
        ))}
        <p data-idle="" className="mt-1.5 text-paper">
          <span className="select-none text-dim">$ </span>
          <span data-caret="" className="caret text-fog" />
        </p>
      </div>

      {/* live: the prompt is yours */}
      {live && (
        <div className="mono-text -mt-2 px-3.5 pb-3.5 md:px-4">
          <div
            ref={logRef}
            role="log"
            aria-live="polite"
            aria-label="Terminal output"
            className="max-h-[11.5rem] overflow-y-auto overscroll-contain [scrollbar-width:none]"
          >
            {lines.map((l, i) => (
              <p key={i} className={`whitespace-pre-wrap break-words ${TONE[l.tone]} ${l.tone === "cmd" ? "mt-1.5" : ""}`}>
                {l.tone === "cmd" && (
                  <span aria-hidden="true" className="select-none text-dim">
                    ${" "}
                  </span>
                )}
                {l.text}
              </p>
            ))}
          </div>
          <label className="mt-1.5 flex items-baseline text-paper">
            {/* a flex item drops its trailing space; keep it, as the printed lines do */}
            <span aria-hidden="true" className="select-none whitespace-pre text-dim">
              ${" "}
            </span>
            <span className="sr-only">Type a command, for example help</span>
            <input
              ref={inputRef}
              type="text"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
              placeholder="type help"
              onKeyDown={onKey}
              className="min-w-0 flex-1 bg-transparent p-0 text-paper caret-violet-hi outline-none placeholder:text-dim"
            />
          </label>
        </div>
      )}
    </div>
  );
}

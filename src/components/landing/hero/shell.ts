/**
 * The hero terminal's shell: a tiny, honest command interpreter.
 *
 * Pure: `run(input)` returns the lines to print and, optionally, an action for
 * the terminal to perform (scroll to a section, go to /about, open a link,
 * clear). Every answer is read from src/content/*: the shell knows nothing
 * the site does not already say. Placeholder links say that they are.
 */
import { hero } from "@/content/landing";
import { site, socialLinks } from "@/content/site";
import { SKILLS, SKILL_CATEGORIES, SKILL_CATEGORY_ORDER } from "@/content/skills";
import { PROJECTS, SIDE_PROJECTS } from "@/content/projects";
import { ACHIEVEMENTS } from "@/content/achievements";

export type Tone = "cmd" | "out" | "dim" | "ok" | "err";
export type Line = { tone: Tone; text: string };
export type Action =
  | { type: "scroll"; target: string }
  | { type: "nav"; href: string }
  | { type: "open"; href: string }
  | { type: "clear" };
export type Result = { lines: Line[]; action?: Action };

const DIRS: Record<string, string> = { stack: "#stack", work: "#work", record: "#record" };

const HELP: [string, string][] = [
  ["whoami", "who runs this system"],
  ["ls", "what is on this page"],
  ["cd <dir>", "go there (stack, work, record, about, ~)"],
  ["skills", "the stack, by layer"],
  ["projects", "what is being built"],
  ["record", "checkpoints so far"],
  ["contact", "where to reach me"],
  ["open <name>", "github, linkedin, email, about"],
  ["play", "the story, as a film"],
  ["clear", "clear the screen"],
];

export const COMMANDS = [
  "help",
  "whoami",
  "current_focus",
  "status",
  "ls",
  "cd",
  "skills",
  "projects",
  "record",
  "contact",
  "open",
  "play",
  "clear",
  "echo",
  "date",
  "exit",
];
const ARGS: Record<string, string[]> = {
  cd: ["stack", "work", "record", "about", "~"],
  open: ["github", "linkedin", "email", "about"],
};

const out = (text: string): Line => ({ tone: "out", text });
const dim = (text: string): Line => ({ tone: "dim", text });
const pad = (s: string, n: number) => (s.length >= n ? `${s}  ` : s + " ".repeat(n - s.length));

function linkFor(name: string) {
  const l = site.links[name as keyof typeof site.links];
  return l ?? null;
}

export function run(raw: string): Result {
  const input = raw.trim();
  if (!input) return { lines: [] };
  const [cmdRaw, ...rest] = input.split(/\s+/);
  const cmd = cmdRaw.toLowerCase();
  const arg = (rest[0] ?? "").toLowerCase().replace(/\/$/, "");

  switch (cmd) {
    case "help":
      return { lines: [...HELP.map(([c, d]) => out(`${pad(c, 13)}${d}`))] };

    case "whoami":
      return { lines: [out(site.name), dim(hero.terminal[0].out)] };
    case "current_focus":
      return { lines: [out(hero.terminal[1].out)] };
    case "status":
      return { lines: [{ tone: "ok", text: hero.terminal[2].out }] };

    case "ls":
      return { lines: [out("stack/   work/   record/   about/")] };

    case "cd": {
      if (!arg || arg === "~" || arg === "/" || arg === "..") return { lines: [], action: { type: "scroll", target: "#top" } };
      if (DIRS[arg]) return { lines: [dim(`→ ${arg}`)], action: { type: "scroll", target: DIRS[arg] } };
      if (arg === "about") return { lines: [dim("→ /about")], action: { type: "nav", href: "/about" } };
      return { lines: [{ tone: "err", text: `cd: no such directory: ${rest[0]}` }] };
    }

    case "skills":
      return {
        lines: SKILL_CATEGORY_ORDER.flatMap((cat) => {
          const items = SKILLS.filter((s) => s.category === cat).map((s) => s.label);
          if (!items.length) return [];
          return [out(`${pad(SKILL_CATEGORIES[cat].code, 6)}${items.join(", ")}`)];
        }),
      };

    case "projects":
      return {
        lines: [
          ...PROJECTS.flatMap((p) => [out(`${p.name} · ${p.era.toLowerCase()}`), dim(`  ${p.oneLiner}`)]),
          ...SIDE_PROJECTS.flatMap((p) => [out(`${p.name} · ${p.status.toLowerCase()}`), dim(`  ${p.kind}`)]),
        ],
      };

    case "record":
      return { lines: ACHIEVEMENTS.map((a) => out(`${pad(a.metric, 6)}${a.title}`)) };

    case "contact":
      return {
        lines: socialLinks.map((l) =>
          l.placeholder ? dim(`${pad(l.label.toLowerCase(), 10)}${l.display} (placeholder)`) : out(`${pad(l.label.toLowerCase(), 10)}${l.display}`),
        ),
      };

    case "open": {
      if (arg === "about") return { lines: [dim("→ /about")], action: { type: "nav", href: "/about" } };
      const l = linkFor(arg);
      if (!l) return { lines: [{ tone: "err", text: `open: unknown target: ${rest[0] ?? ""}`.trim() }, dim("try: open github")] };
      if (l.placeholder) return { lines: [dim(`${l.display}: link pending (placeholder)`)] };
      return { lines: [dim(`→ ${l.display}`)], action: { type: "open", href: l.href } };
    }

    case "play":
      return { lines: [dim("→ /about, playing")], action: { type: "nav", href: "/about?play=1" } };

    case "clear":
      return { lines: [], action: { type: "clear" } };

    case "echo":
      return { lines: [out(input.slice(cmdRaw.length).trim())] };

    case "date":
      return { lines: [out(new Date().toString().replace(/\s\(.*\)$/, ""))] };

    case "exit":
      return { lines: [out("there is no exit. the system is still running.")] };

    case "sudo":
      return { lines: [{ tone: "err", text: "permission denied: this system runs on curiosity, not root." }] };

    default:
      return { lines: [{ tone: "err", text: `command not found: ${cmdRaw}` }, dim("type help")] };
  }
}

/** Tab completion: the unique continuation of a command or its argument, if any. */
export function complete(raw: string): string {
  const parts = raw.split(/\s+/);
  if (parts.length <= 1) {
    const hits = COMMANDS.filter((c) => c.startsWith(parts[0].toLowerCase()));
    return hits.length === 1 ? `${hits[0]} ` : raw;
  }
  const opts = ARGS[parts[0].toLowerCase()] ?? [];
  const last = parts[parts.length - 1].toLowerCase();
  const hits = opts.filter((o) => o.startsWith(last));
  if (hits.length !== 1) return raw;
  parts[parts.length - 1] = hits[0];
  return parts.join(" ");
}

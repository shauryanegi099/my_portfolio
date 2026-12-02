"use client";

/**
 * WORK (#work) — built, and being built. Two projects, two compositions
 * (spreads, not cards), each anchored by a live figure.
 *
 *   02 ───────────────────────────────────────────────────────── WORK
 *   Built, and being built.
 *
 *   02.1  ● NOW · BUILDING ─────────────────────── QUANTITATIVE TRADING & …   feature
 *   Lazybull Quant Master        ┌ FIG. 3 · GBM Monte Carlo ───────────────┐
 *   one-liner (statement)        │                                         │
 *   description                  │                                         │
 *   AREAS / ROLE / LINK          └─────────────────────────────────────────┘
 *
 *   ┌ FIG. 4 · reflowing wireframe ──────┐     02.2  BEFORE · AGENCY ──         mirrored
 *   │                                    │     Starscale
 *   │                                    │     one-liner, description
 *   └────────────────────────────────────┘     AREAS / ROLE / LINK
 *
 * Lazybull is the feature: a full-width meta rule, text 5/12 + figure 7/12.
 * Starscale mirrors it more quietly: figure 6/12, a column of air, text 5/12
 * hung from the figure's top and closing on its baseline.
 * The section's motion lives in the figures; the copy arrives quietly (names
 * rise out of masks, rules draw, the rest fades in once). Reduced motion:
 * everything is simply there. Phones: text first, then the figure, full width.
 */
import { useRef, type ReactNode } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { PROJECTS, SIDE_PROJECTS, workCopy, type Project, type ProjectLink, type SideProject } from "@/content/projects";
import SectionHeader from "@/components/ui/SectionHeader";
import SplitReveal from "@/components/ui/SplitReveal";
import Scramble from "@/components/ui/Scramble";
import Placeholder from "@/components/ui/Placeholder";
import LazybullFigure from "./LazybullFigure";
import StarscaleFigure from "./StarscaleFigure";

/** the section is 02; its projects are 02.1, 02.2 in content order */
const entry = (id: Project["id"]) => {
  const i = PROJECTS.findIndex((p) => p.id === id);
  return { project: PROJECTS[i], index: `02.${i + 1}` };
};

export default function Work() {
  const root = useRef<HTMLElement>(null);
  const lazybull = entry("lazybull");
  const starscale = entry("starscale");

  useGSAP(
    () => {
      const section = root.current;
      if (!section || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      section.querySelectorAll<HTMLElement>("[data-project]").forEach((art) => {
        const q = gsap.utils.selector(art);
        gsap
          .timeline({ scrollTrigger: { trigger: art, start: "top 80%", once: true } })
          .from(q("[data-rule]"), { scaleX: 0, transformOrigin: "left center", duration: 1.5, ease: "glide" }, 0)
          .from(q("[data-fade]"), { opacity: 0, duration: 1.3, stagger: 0.1, ease: "power2.out" }, 0.3)
          .from(q("[data-row-rule]"), { scaleX: 0, transformOrigin: "left center", duration: 1.3, stagger: 0.08 }, 0.5)
          .from(q("[data-row-value]"), { opacity: 0, duration: 1, stagger: 0.08, ease: "power2.out" }, 0.65);
      });
    },
    { scope: root },
  );

  return (
    <section id="work" ref={root} aria-labelledby="work-title" className="relative py-28 md:py-40">
      <div className="frame gutter">
        <SectionHeader index="02" label={workCopy.label} title={workCopy.title} id="work-title" />

        {/* 02.1 — the feature */}
        <article
          data-project=""
          aria-labelledby="work-lazybull"
          className="mt-20 grid grid-cols-12 gap-x-4 md:mt-28 md:gap-x-6 lg:mt-32"
        >
          <Meta index={lazybull.index} project={lazybull.project} wide />

          <div className="col-span-12 mt-9 flex flex-col md:mt-12 lg:col-span-5 lg:mt-14">
            <Name id="work-lazybull">{lazybull.project.name}</Name>
            <p className="mono-label mt-4 text-mute lg:hidden">{lazybull.project.kind}</p>
            <Body project={lazybull.project} />
            <Datasheet project={lazybull.project} className="mt-12 lg:mt-auto lg:pt-12" />
          </div>

          <LazybullFigure
            figure={lazybull.project.figure}
            className="col-span-12 mt-14 md:mt-16 lg:col-span-7 lg:mt-14"
          />
        </article>

        {/* 02.2 — mirrored: figure left, text right */}
        <article
          data-project=""
          aria-labelledby="work-starscale"
          className="mt-28 grid grid-cols-12 gap-x-4 md:mt-36 md:gap-x-6 lg:mt-48"
        >
          <div className="order-1 col-span-12 flex flex-col lg:order-2 lg:col-span-5 lg:col-start-8">
            <Meta index={starscale.index} project={starscale.project} />
            <Name id="work-starscale" className="mt-9 md:mt-10">
              {starscale.project.name}
            </Name>
            <p className="mono-label mt-4 text-mute">{starscale.project.kind}</p>
            <Body project={starscale.project} />
            <Datasheet project={starscale.project} className="mt-12 lg:mt-auto lg:pt-12" />
          </div>

          <StarscaleFigure
            figure={starscale.project.figure}
            className="order-2 col-span-12 mt-14 md:mt-16 lg:order-1 lg:col-span-6 lg:mt-0"
          />
        </article>

        {/* 02.3+ — smaller builds: one quiet row each, no figure */}
        {SIDE_PROJECTS.map((p, i) => (
          <SideEntry key={p.id} project={p} index={`02.${PROJECTS.length + i + 1}`} />
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- parts */

/** `02.1  ● NOW · BUILDING ──── KIND` (wide) or `02.2  BEFORE · AGENCY ──` */
function Meta({ index, project, wide = false }: { index: string; project: Project; wide?: boolean }) {
  return (
    <div className={`flex items-center gap-4 ${wide ? "col-span-12" : ""}`}>
      <Scramble className="mono-label text-paper">{index}</Scramble>
      <p className="mono-label flex items-center gap-2.5 text-fog">
        {project.live && <span className="status-dot" aria-hidden="true" />}
        <span>
          {project.era}
          <span aria-hidden="true" className="px-1.5 text-dim">
            ·
          </span>
          {project.status}
        </span>
      </p>
      <span
        aria-hidden="true"
        data-rule=""
        className={`h-px bg-line-strong ${wide ? "flex-1" : "w-10 md:w-16"}`}
      />
      {wide && <p className="mono-label hidden text-mute lg:block">{project.kind}</p>}
    </div>
  );
}

function Name({ id, children, className = "" }: { id: string; children: string; className?: string }) {
  return (
    <SplitReveal as="h3" id={id} type="lines" variant="rise" className={`text-title font-medium ${className}`}>
      {children}
    </SplitReveal>
  );
}

/** one-liner as a statement, then the description; a short closing line reads as a kicker */
function Body({ project }: { project: Project }) {
  return (
    <>
      <p data-fade="" className="text-balance-safe mt-7 max-w-[28ch] text-statement text-paper md:mt-8">
        {project.oneLiner}
      </p>
      <div data-fade="" className="mt-7 max-w-[34rem] space-y-4 text-lead text-fog">
        {project.description.map((para) => (
          <p key={para} className={para.length < 48 ? "text-paper" : undefined}>
            {para}
          </p>
        ))}
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="relative grid grid-cols-[5.5rem_1fr] items-baseline gap-x-4 py-3">
      <span aria-hidden="true" data-row-rule="" className="absolute inset-x-0 top-0 h-px bg-line-strong" />
      <dt className="mono-label text-mute">{label}</dt>
      <dd data-row-value="" className="mono-text min-w-0 text-paper">
        {children}
      </dd>
    </div>
  );
}

/** areas · role · links, as a datasheet (same rhythm as the hero's facts) */
function Datasheet({ project, className = "" }: { project: Project; className?: string }) {
  return (
    <dl className={`max-w-[34rem] ${className}`}>
      <Row label="Areas">
        <ul className="flex flex-wrap gap-x-2 gap-y-0.5">
          {project.areas.map((a, i) => (
            <li key={a}>
              {a}
              {i < project.areas.length - 1 && (
                <span aria-hidden="true" className="pl-2 text-dim">
                  /
                </span>
              )}
            </li>
          ))}
        </ul>
      </Row>
      <Row label="Role">
        {project.role.placeholder ? <Placeholder>{project.role.value}</Placeholder> : project.role.value}
      </Row>
      {project.links.length > 0 && <LinksRow links={project.links} />}
    </dl>
  );
}

function LinksRow({ links }: { links: ProjectLink[] }) {
  return (
    <Row label={links.length > 1 ? "Links" : "Link"}>
      <span className="flex flex-wrap gap-x-4">
        {links.map((l) =>
          l.href ? (
            <a
              key={l.label}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="link"
              className="underline decoration-line-strong underline-offset-4 transition-[color] hover:text-violet-hi"
            >
              {l.label} ↗
            </a>
          ) : (
            <Placeholder key={l.label}>link pending</Placeholder>
          ),
        )}
      </span>
    </Row>
  );
}

/** A smaller build: meta line, name and kind on the left, what it is + datasheet on the right. */
function SideEntry({ project, index }: { project: SideProject; index: string }) {
  const id = `work-${project.id}`;
  return (
    <article
      data-project=""
      aria-labelledby={id}
      className="mt-28 grid grid-cols-12 gap-x-4 md:mt-36 md:gap-x-6 lg:mt-40"
    >
      <div className="col-span-12 flex items-center gap-4">
        <Scramble className="mono-label text-paper">{index}</Scramble>
        <p className="mono-label text-fog">
          Also
          <span aria-hidden="true" className="px-1.5 text-dim">
            ·
          </span>
          {project.status}
        </p>
        <span aria-hidden="true" data-rule="" className="h-px flex-1 bg-line-strong" />
      </div>
      <div className="col-span-12 mt-9 md:mt-10 lg:col-span-5">
        <Name id={id} className="font-mono! tracking-[-0.02em]">
          {project.name}
        </Name>
        <p className="mono-label mt-4 text-mute">{project.kind}</p>
      </div>
      <div className="col-span-12 mt-7 lg:col-span-6 lg:col-start-7 lg:mt-10">
        <p data-fade="" className="max-w-[40rem] text-lead text-fog">
          {project.oneLiner}
        </p>
        <dl className="mt-10 max-w-[34rem]">
          <Row label="Areas">{project.areas.join("  /  ")}</Row>
          {project.links.length > 0 && <LinksRow links={project.links} />}
        </dl>
      </div>
    </article>
  );
}

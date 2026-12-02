/**
 * SITE-WIDE FACTS & LINKS
 * ----------------------------------------------------------------------------
 * Everything marked `placeholder: true` is NOT real yet. Replace the value and
 * flip the flag to `false`. Placeholder values render with a visible
 * ‹placeholder› marker so they can't ship by accident unnoticed.
 */

export type SiteLink = {
  label: string;
  href: string;
  /** Short human display, e.g. "github.com/handle" */
  display: string;
  placeholder: boolean;
};

export const site = {
  name: "Shaurya Negi",
  firstName: "Shaurya",
  /** process-style identifier used in HUD / terminal accents */
  handle: "shaurya.negi",
  role: "Developer & technical founder",
  /** <meta name="description"> */
  description:
    "Shaurya Negi: developer and technical founder, writing code since Class 6. Building Lazybull Quant Master, a quantitative trading, backtesting, simulation and learning ecosystem.",
  /** Shown in the header status pill (green dot = live) */
  status: {
    long: "Building Lazybull Quant Master",
    short: "Building Lazybull",
  },
  /** Canonical URL. PLACEHOLDER until deployed. */
  url: "https://example.com",
  urlIsPlaceholder: true,

  links: {
    // PLACEHOLDER: replace with your GitHub profile
    github: {
      label: "GitHub",
      href: "https://github.com/your-username",
      display: "github.com/your-username",
      placeholder: true,
    },
    // PLACEHOLDER: replace with your LinkedIn profile
    linkedin: {
      label: "LinkedIn",
      href: "https://www.linkedin.com/in/your-profile",
      display: "linkedin.com/in/your-profile",
      placeholder: true,
    },
    // PLACEHOLDER: replace with your email
    email: {
      label: "Email",
      href: "mailto:you@example.com",
      display: "you@example.com",
      placeholder: true,
    },
  } satisfies Record<string, SiteLink>,
} as const;

export const socialLinks: SiteLink[] = [site.links.github, site.links.linkedin, site.links.email];

/** Landing page navigation (in-page anchors) */
export const landingNav = [
  { label: "Stack", href: "/#stack" },
  { label: "Work", href: "/#work" },
  { label: "Record", href: "/#record" },
] as const;

/** The two pages, as the site itself names them */
export const pages = {
  interface: { href: "/", label: "The engineering interface", short: "Interface" },
  story: { href: "/about", label: "The human behind the code", short: "About" },
} as const;

export const colophon =
  "Designed and engineered by Shaurya Negi. Built with Next.js, GSAP and Three.js. Set in Host Grotesk and Geist Mono.";

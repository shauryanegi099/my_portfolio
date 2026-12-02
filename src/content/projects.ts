/**
 * PROJECTS
 * ----------------------------------------------------------------------------
 * Only facts provided by the owner. No metrics, users, revenue or trading
 * results are claimed anywhere. Visualizations use clearly-labelled synthetic
 * data.
 *
 * Fields marked PLACEHOLDER are rendered with a visible ‹placeholder› marker.
 */

export type ProjectLink = { label: string; href: string | null; placeholder: boolean };

export type Project = {
  id: "lazybull" | "starscale";
  name: string;
  /** "Now" / "Before" */
  era: string;
  status: string;
  live: boolean;
  kind: string;
  oneLiner: string;
  description: string[];
  /** Domain areas, not a tech stack (the stack isn't confirmed) */
  areas: string[];
  role: { value: string; placeholder: boolean };
  links: ProjectLink[];
  figure: { title: string; caption: string };
};

export const PROJECTS: Project[] = [
  {
    id: "lazybull",
    name: "Lazybull Quant Master",
    era: "Now",
    status: "Building",
    live: true,
    kind: "Quantitative trading & learning platform",
    oneLiner: "A quantitative trading, backtesting, simulation and learning ecosystem.",
    description: [
      "Lazybull is where everything I care about meets: markets, mathematics and software. A place to turn a market idea into a hypothesis, the hypothesis into a strategy, and the strategy into something you can backtest, stress with simulation and actually understand.",
      "Half engine, half classroom.",
    ],
    areas: ["Quantitative trading", "Backtesting", "Simulation", "AI-driven systems", "Learning"],
    role: { value: "Building it", placeholder: false },
    links: [
      // PLACEHOLDER: add the live URL / repo when public
      { label: "Visit", href: null, placeholder: true },
    ],
    figure: {
      title: "Fig. 3",
      caption:
        "Monte Carlo paths under geometric Brownian motion. Synthetic data, illustrative only: not a strategy, not a result.",
    },
  },
  {
    id: "starscale",
    name: "Starscale",
    era: "Before",
    status: "Agency",
    live: false,
    kind: "Web development agency",
    oneLiner: "A web development agency, and a chapter in learning to build for the real world.",
    description: [
      "Starscale is where my code met other people's problems: briefs, feedback, and websites that have to work for people who will never wonder how.",
      "It's where I learned the other half of engineering: turning an idea into a product someone actually uses.",
    ],
    areas: ["Web development", "Client work", "Digital products"],
    // PLACEHOLDER: your exact role at Starscale
    role: { value: "Your role at Starscale", placeholder: true },
    links: [
      // PLACEHOLDER: agency site / case studies
      { label: "Visit", href: null, placeholder: true },
    ],
    figure: {
      title: "Fig. 4",
      caption: "A layout reflowing across breakpoints: the everyday geometry of agency work.",
    },
  },
];

export const workCopy = {
  label: "Work",
  title: "Built, and being built.",
} as const;

import type { Metadata, Viewport } from "next";
import { Geist_Mono, Host_Grotesk } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

import SmoothScroll from "@/components/system/SmoothScroll";
import { TransitionProvider } from "@/components/system/PageTransition";
import Cursor from "@/components/system/Cursor";
import SiteHeader from "@/components/system/SiteHeader";
import { EquationsProvider } from "@/components/ui/Equation";
import { renderEquations } from "@/lib/tex";
import { site } from "@/content/site";

const grotesk = Host_Grotesk({
  subsets: ["latin"],
  variable: "--font-host-grotesk",
  display: "swap",
});

const mono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.name} · Developer & technical founder`,
    template: `%s · ${site.name}`,
  },
  description: site.description,
  applicationName: site.name,
  authors: [{ name: site.name }],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    title: `${site.name} · Curiosity compiles into code.`,
    description: site.description,
    siteName: site.name,
  },
  twitter: {
    card: "summary_large_image",
    title: `${site.name} · Curiosity compiles into code.`,
    description: site.description,
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0c",
  colorScheme: "dark",
};

/**
 * Runs before paint: marks JS + reduced-motion on <html> so reveal targets can
 * be hidden pre-hydration (no flash of un-animated text) without ever hiding
 * content from no-JS or reduced-motion visitors. `reduced` follows the OS
 * setting live, matching gsap.matchMedia in the sections.
 */
const bootScript = `(function(){var d=document.documentElement;d.classList.add('js');try{var m=window.matchMedia('(prefers-reduced-motion: reduce)'),s=function(){d.classList.toggle('reduced',m.matches)};s();m.addEventListener('change',s)}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const equations = renderEquations();
  return (
    <html lang="en" className={`${grotesk.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <SmoothScroll>
          <TransitionProvider>
            <EquationsProvider value={equations}>
              <SiteHeader />
              {children}
            </EquationsProvider>
          </TransitionProvider>
        </SmoothScroll>
        <Cursor />
        <div className="grain" aria-hidden="true" />
      </body>
    </html>
  );
}

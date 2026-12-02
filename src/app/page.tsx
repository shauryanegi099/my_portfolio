import Hero from "@/components/landing/Hero";
import Stack from "@/components/landing/Stack";
import Work from "@/components/landing/Work";
import Record from "@/components/landing/Record";
import Gateway from "@/components/landing/Gateway";
import SiteFooter from "@/components/landing/SiteFooter";
import { site, socialLinks } from "@/content/site";

/**
 * Structured data (schema.org Person). Only real values: placeholder links are
 * left out of sameAs until they're filled in src/content/site.ts.
 */
const personJsonLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: site.name,
  url: site.url,
  description: site.description,
  jobTitle: site.role,
  sameAs: socialLinks.filter((l) => !l.placeholder && l.href.startsWith("http")).map((l) => l.href),
};

/**
 * PAGE 01 — THE ENGINEERING INTERFACE
 * Purpose: make someone think "this person knows how to build."
 * Order of the argument: who (hero) → what with (stack) → what built (work)
 * → proof (record) → invitation to the human story (gateway).
 */
export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd).replace(/</g, "\\u003c") }}
      />
      <main id="main" className="relative">
        <Hero />
        <Stack />
        <Work />
        <Record />
        <Gateway />
      </main>
      <SiteFooter />
    </>
  );
}

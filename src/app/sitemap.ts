import type { MetadataRoute } from "next";
import { pages, site } from "@/content/site";

/** Built from site.url: set the real canonical URL in src/content/site.ts. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${site.url}${pages.interface.href === "/" ? "" : pages.interface.href}`, changeFrequency: "monthly", priority: 1 },
    { url: `${site.url}${pages.story.href}`, changeFrequency: "monthly", priority: 0.8 },
  ];
}

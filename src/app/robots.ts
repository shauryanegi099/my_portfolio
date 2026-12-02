import type { MetadataRoute } from "next";
import { site } from "@/content/site";

/** Built from site.url: set the real canonical URL in src/content/site.ts. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${site.url}/sitemap.xml`,
  };
}

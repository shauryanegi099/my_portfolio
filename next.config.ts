import type { NextConfig } from "next";

/**
 * Notes
 * - `cacheComponents` is intentionally OFF. With it on, Next 16 keeps previous
 *   routes mounted inside a hidden <Activity>, which fights GSAP ScrollTrigger
 *   pins and keeps WebGL contexts alive across navigations. This site is fully
 *   static, so the classic unmount-on-navigate model is the right one.
 * - `devIndicators: false` keeps the Next.js dev badge out of visual reviews.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  turbopack: {
    // A stray package-lock.json lives in the home directory; pin the root here.
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

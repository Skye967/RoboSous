import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // /restaurant opens Sales. /sales, and /setup with its Dishes, Recipes and
  // Restaurant pages, forward too, kept for bookmarks; the query (?night=,
  // ?dish=, ?recipe=) passes through. Temporary, so a browser doesn't remember
  // them for good.
  redirects() {
    return [
      {
        source: "/restaurant",
        destination: "/restaurant/sales",
        permanent: false,
      },
      { source: "/sales", destination: "/restaurant/sales", permanent: false },
      { source: "/setup", destination: "/restaurant/sales", permanent: false },
      {
        source: "/setup/restaurant",
        destination: "/restaurant/settings",
        permanent: false,
      },
      {
        source: "/setup/:section(dishes|recipes)",
        destination: "/restaurant/:section",
        permanent: false,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  experimental: {
    // A count sheet's page, or an order guide's PDF or photo, is sent to a
    // Server Action whole, up to MAX_PAGE_BYTES in lib/order.ts; this raises
    // the limit for every action.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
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

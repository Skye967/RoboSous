import type { MetadataRoute } from "next";

// The PNGs are renders of app/icon.svg, whose glyph sits inside the maskable safe
// zone, so one file serves as `maskable` too.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RoboSous",
    description: "Tonight's covers and what to prep.",
    start_url: "/",
    display: "standalone",
    // Mirror `--background` in app/globals.css; a manifest can't read CSS.
    background_color: "#faf7f2",
    theme_color: "#faf7f2",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

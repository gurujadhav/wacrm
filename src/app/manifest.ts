import type { MetadataRoute } from "next";

// Web app manifest. Needed for Web Push on iPhone/iPad: Safari only
// offers push to a site the user has added to their Home Screen, and
// that needs a manifest with `display: standalone`. Harmless elsewhere
// (Chrome/Edge also use it for "Install app").
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "wacrm",
    short_name: "wacrm",
    start_url: "/inbox",
    scope: "/",
    display: "standalone",
    background_color: "#020617",
    theme_color: "#020617",
    icons: [
      { src: "/icon", sizes: "32x32", type: "image/png" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}

import type { MetadataRoute } from "next";

// Install metadata (Add to Home Screen / PWA). Icons are generated into public/icons from the brand pack in Docs/branding.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MailPilot",
    short_name: "MailPilot",
    description: "Cold email that sends like a person, from your own Gmail.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F3F0E9",
    theme_color: "#101010",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

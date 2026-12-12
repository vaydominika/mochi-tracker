import type { MetadataRoute } from "next";

// Lets Mochi be added to a phone's Home Screen (PLT-02), which iPhone needs for reminders.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mochi", short_name: "Mochi", description: "Life happens. Mochi remembers.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#fbf7f2", theme_color: "#f9dde5",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MyLearn",
    short_name: "MyLearn",
    description: "เรียนทีละบท สอบ ทบทวน และเก็บ Level ความรู้",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0d1020",
    theme_color: "#0d1020",
    lang: "th",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}

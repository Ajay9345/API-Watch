import type { NextConfig } from "next";

// Fully static site: `next build` writes ./out, deployable to Vercel or any static host.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: false,
  poweredByHeader: false,
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/lampe-family-tree",
  trailingSlash: true,
  images: { unoptimized: true },
  compress: true,
  devIndicators: false,
};

export default nextConfig;

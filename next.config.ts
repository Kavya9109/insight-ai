import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "github.com" },
    ],
  },
  async headers() {
    return [
      {
        // Cache Lottie JSON and other static assets for 1 year in the browser
        source: "/:file(.*\\.json|.*\\.png|.*\\.svg|.*\\.ico|.*\\.webp)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;

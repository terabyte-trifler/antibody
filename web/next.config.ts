import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // The repo root is the monorepo; pin tracing here so a stray lockfile
  // higher up (e.g. in $HOME) is not taken as the workspace root.
  outputFileTracingRoot: path.join(__dirname),
  poweredByHeader: false,
  // Defence in depth for TH-14: rendering already escapes everything, and
  // these stop plugins, framing, foreign form posts and remote images.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;

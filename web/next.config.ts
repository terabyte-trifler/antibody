import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // The repo root is the monorepo; pin tracing here so a stray lockfile
  // higher up (e.g. in $HOME) is not taken as the workspace root.
  outputFileTracingRoot: path.join(__dirname),
  poweredByHeader: false,
};

export default nextConfig;

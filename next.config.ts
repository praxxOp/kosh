import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The agent is the home screen now; keep old links to /agent working.
  async redirects() {
    return [{ source: "/agent", destination: "/", permanent: true }];
  }
};

export default nextConfig;

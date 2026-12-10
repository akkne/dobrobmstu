import type { NextConfig } from "next";

function gatewayOrigin(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("CALLING_API_ORIGIN requires an HTTP(S) origin.");
  }
  return url.origin;
}

const origin = gatewayOrigin(process.env.CALLING_API_ORIGIN ?? "http://127.0.0.1:8000");

const config: NextConfig = {
  output: "standalone",
  assetPrefix: process.env.CALLING_ASSET_PREFIX,
  turbopack: { root: __dirname },
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${origin}/api/v1/:path*` }];
  },
};

export default config;

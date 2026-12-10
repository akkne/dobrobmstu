import type { NextConfig } from "next";
import { resolve } from "node:path";
import { gatewayOrigin } from "./lib/config";

const config: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@potok/news-admin"],
  turbopack: { root: resolve(process.cwd(), "..") },
  async rewrites() {
    // Deployed proxies route API paths straight to the Gateway for streaming uploads.
    const gateway = gatewayOrigin();
    return [{ source: "/api/v1/:path*", destination: gateway + "/api/v1/:path*" }];
  },
};

export default config;

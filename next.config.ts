import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  turbopack: { root: __dirname },
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  ...(process.env.HOMEFIN_CLOUDFLARE_BUILD === "1" && {
    images: { unoptimized: true },
  }),
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
      ],
    }, {
      source: "/:private(auth|sign-in|sign-up|bookings|cart|checkout|favourites|profile|catalogue|kitchen|admin)/:path*",
      headers: [{ key: "X-Robots-Tag", value: "noindex" }],
    }];
  },
};

export default nextConfig;

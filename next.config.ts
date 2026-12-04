import type { NextConfig } from "next";

const backendUrl = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5086").replace(/\/$/, "");

/**
 * Next.js 16 configuration for Cyroxen SOC Console.
 *
 * Note on `cacheComponents`: Disabled for this client-heavy dynamic SOC console.
 * In Next.js 16, `cacheComponents: true` enables PPR + `<Activity>` route state
 * preservation and requires explicit Suspense boundaries around dynamic/searchParams
 * access while disallowing `dynamic = "force-dynamic"`. Standard App Router mode
 * avoids hydration/prerender friction for JWT-authenticated routes and OAuth/reset
 * callbacks.
 */
const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
      {
        source: "/logs",
        destination: `${backendUrl}/logs`,
      },
      {
        source: "/logs/:path*",
        destination: `${backendUrl}/logs/:path*`,
      },
      {
        source: "/health",
        destination: `${backendUrl}/health`,
      },
    ];
  },
};

export default nextConfig;

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Self-contained server in .next/standalone, which the Dockerfile copies.
  output: "standalone",
  experimental: {
    // Optimise package imports to reduce JS bundle size
    optimizePackageImports: ["lucide-react", "recharts", "@radix-ui/react-icons"],
    // Security upgrade agent
    agentUpgrade: "security",
  },
  // During local dev, never serve from browser cache (avoids stale JS/CSS on localhost).
  // In production Next.js already caches hashed assets forever and revalidates HTML,
  // so no override is needed there.
  async headers() {
    if (process.env.NODE_ENV === "production") return [];
    return [{ source: "/(.*)", headers: [{ key: "Cache-Control", value: "no-store" }] }];
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@mochi/ui", "@mochi/api-contracts", "@mochi/db"],
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "web-push"],
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // Google returns a one-use authorization code in this query string.
  logging: { incomingRequests: { ignore: [/\/api\/auth\/callback\/google(?:\?|$)/] } },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default config;

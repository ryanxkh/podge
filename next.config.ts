import { withEve } from "eve/next";
import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          {
            key: "Content-Security-Policy",
            value: "base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
};

export default withEve(config);

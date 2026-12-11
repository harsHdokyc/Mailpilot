import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@mailpilot/shared"],
  experimental: {
    externalDir: true, // lets routes import supabase/functions/_shared/gmail.ts
    staleTimes: { dynamic: 30, static: 180 }, // keep visited pages in Next's client router cache so going back/forward is instant
  },
};
export default config;

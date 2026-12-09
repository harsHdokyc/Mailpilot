import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@mailpilot/shared"],
  experimental: { externalDir: true }, // lets routes import supabase/functions/_shared/gmail.ts
};
export default config;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite is only used for local development without a Neon database.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Hide the "Rendering…" bubble in development. Real errors still show.
  devIndicators: false,
  // Lets you open the dev server at 127.0.0.1 too, e.g. signed in as a partner there while the team uses localhost.
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;

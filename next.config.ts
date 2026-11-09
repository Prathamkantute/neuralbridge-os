import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // libSQL ships native binaries; load it from node_modules at runtime instead of bundling.
  serverExternalPackages: ["@libsql/client", "libsql"],
  experimental: {
    serverActions: {
      // Client files (briefs, PDFs, transcripts) are uploaded through server actions.
      bodySizeLimit: "26mb",
    },
  },
};

export default nextConfig;

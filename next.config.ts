import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the wallet libraries on the server only.
  serverExternalPackages: ["@x402/fetch", "@x402/evm", "viem"],
};

export default nextConfig;

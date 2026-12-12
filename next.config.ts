import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare"
import type { NextConfig } from "next"

if (process.env.NODE_ENV === "development") {
  void initOpenNextCloudflareForDev()
}

const nextConfig: NextConfig = {
  reactCompiler: true,
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
}

export default nextConfig

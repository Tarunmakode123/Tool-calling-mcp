import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@modelcontextprotocol/sdk",
    "@langchain/langgraph",
    "@langchain/google-genai",
    "@langchain/core",
  ],
};

export default nextConfig;

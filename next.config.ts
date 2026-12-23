import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'export',
  agentRules: false,
  reactStrictMode: true,
  images: { unoptimized: true },
};

export default config;

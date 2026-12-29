import type { NextConfig } from 'next';
import { assetFolder } from './scripts/asset-folder.mjs';

const config: NextConfig = {
  output: 'export',
  // Scripts live in a folder named after the headers. Browsers keep scripts for a year together with their headers, and
  // refuse to start a kept worker whose headers no longer fit the page. New headers therefore mean new addresses.
  // scripts/move-assets.mjs puts the files there. (Next's own deploymentId reloads the page on every step to another
  // page, which would lose the visitor's files.)
  assetPrefix: process.env.NODE_ENV === 'production' ? `/${assetFolder()}` : undefined,
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  images: { unoptimized: true },
};

export default config;

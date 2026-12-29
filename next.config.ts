import type { NextConfig } from 'next';
import { assetFolder } from './scripts/asset-folder.mjs';

const live = process.env.NODE_ENV === 'production';

const config: NextConfig = {
  // On this computer the pages get the two headers that let workers share memory, as on the live site (see vercel.json).
  // Without them everything that runs on the processor uses one core
  ...(live ? { output: 'export' } : { headers: async () => [{ source: '/:path*', headers: [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin' }, { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' }] }] }),
  // Scripts live in a folder named after the headers. Browsers keep scripts for a year together with their headers, and
  // refuse to start a kept worker whose headers no longer fit the page. New headers therefore mean new addresses.
  // scripts/move-assets.mjs puts the files there. (Next's own deploymentId reloads the page on every step to another
  // page, which would lose the visitor's files.)
  assetPrefix: live ? `/${assetFolder()}` : undefined,
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  images: { unoptimized: true },
};

export default config;

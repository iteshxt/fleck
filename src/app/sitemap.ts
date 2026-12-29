import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';
import { TOOLS } from '@/lib/tools';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', ...TOOLS.map((t) => t.path), '/about', '/privacy', '/data', '/terms', '/licences'].map((path) => ({ url: `${SITE.url}${path}` }));
}

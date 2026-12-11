import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';

import { resolveServerEnv } from '../lib/env-chrome/resolve';
import { sitemapFor } from '../lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapFor(resolveServerEnv(), headers().get('host'), new Date());
}

import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';

import { resolveServerEnv } from '../lib/env-chrome/resolve';
import { robotsFor } from '../lib/seo';

export default function robots(): MetadataRoute.Robots {
  return robotsFor(resolveServerEnv(), headers().get('host'));
}

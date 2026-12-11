import type { MetadataRoute } from 'next';

import type { AppEnv } from './env-chrome/chrome';

/**
 * Search setup for the public site. Only production on fieldview.live (or www)
 * is open to search engines; UAT, dev, local and raw Railway hosts get
 * `Disallow: /`, an empty sitemap and a noindex robots tag.
 */

export const SITE_URL = 'https://fieldview.live';
export const SITE_NAME = 'FieldView.Live';

export const SEO_TITLE = 'Live Stream Youth Sports Games | FieldView.Live';
export const SEO_DESCRIPTION =
  'Live stream youth sports games with one link parents keep. Connect a Veo camera, keep games free or charge per game, and the team is paid through Stripe.';

export const GUIDE_PATH = '/guides/how-to-live-stream-youth-sports';
export const GUIDE_TITLE = 'How to Live Stream a Youth Sports Game';
export const GUIDE_DESCRIPTION =
  'A game-day checklist for coaches and team parents: the camera, the one link parents keep, free or paid games, and where to put the camera.';

/** Public pages worth listing for search engines. */
export const SITEMAP_PATHS: readonly string[] = ['/', '/schools', GUIDE_PATH, '/privacy', '/terms', '/sms'];

/**
 * Signed-in areas, private watch links, checkout, tests and demos. Team watch
 * pages (/direct, /lite, /watch, /<org>/<team>) are left crawlable but are not
 * listed in the sitemap.
 */
export const NO_CRAWL_PATHS: readonly string[] = [
  '/account',
  '/owners/',
  '/superadmin',
  '/console',
  '/settings',
  '/purchases',
  '/mfa',
  '/coupons',
  '/revenue',
  '/login',
  '/checkout/',
  '/verify',
  '/reset-password',
  '/forgot-password',
  '/stream/',
  '/play/',
  '/test',
  '/poc/',
  '/theme-demo',
  '/demo',
  '/api/',
];

/** Pages inside a blocked prefix that should stay crawlable. */
export const CRAWL_EXCEPTIONS: readonly string[] = ['/owners/register'];

const PRODUCTION_HOST = /^(www\.)?fieldview\.live$/i;

function hostname(host: string | null | undefined): string {
  return String(host ?? '')
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
}

/** True only for the production deployment answering on fieldview.live or www. */
export function isIndexable(env: AppEnv, host: string | null | undefined): boolean {
  return env === 'production' && PRODUCTION_HOST.test(hostname(host));
}

export function robotsFor(env: AppEnv, host: string | null | undefined): MetadataRoute.Robots {
  if (!isIndexable(env, host)) {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }
  return {
    rules: [{ userAgent: '*', allow: ['/', ...CRAWL_EXCEPTIONS], disallow: [...NO_CRAWL_PATHS] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}

export function sitemapFor(env: AppEnv, host: string | null | undefined, lastModified: Date): MetadataRoute.Sitemap {
  if (!isIndexable(env, host)) return [];
  return SITEMAP_PATHS.map((path) => ({
    url: path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`,
    lastModified,
    changeFrequency: path === '/' ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : 0.5,
  }));
}

/** Page metadata for a public page: canonical plus a share card with that page's own title and text. */
export function pageMetadata(opts: { path: string; title: string; description: string; type?: 'website' | 'article' }) {
  return {
    alternates: { canonical: opts.path },
    openGraph: {
      type: opts.type ?? 'website',
      siteName: SITE_NAME,
      url: opts.path,
      title: opts.title,
      description: opts.description,
    },
    twitter: { card: 'summary' as const, title: opts.title, description: opts.description },
  };
}

export function softwareApplicationJsonLd(): Record<string, unknown> {
  // No `offers`: there is no fixed FieldView price. Teams set their own game
  // prices and FieldView takes a platform fee that an admin can change.
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Web',
    description: SEO_DESCRIPTION,
    publisher: { '@type': 'Organization', name: 'Noctusoft, Inc.', url: 'https://noctusoft.com' },
  };
}

export function guideJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: GUIDE_TITLE,
    description: GUIDE_DESCRIPTION,
    mainEntityOfPage: `${SITE_URL}${GUIDE_PATH}`,
    publisher: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/` },
  };
}

/** Serialises JSON-LD for a <script> tag; escapes "<" so the content cannot close the tag. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

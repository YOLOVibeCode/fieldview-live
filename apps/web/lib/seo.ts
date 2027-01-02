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

export const COACHES_PATH = '/coaches';
export const COACHES_TITLE = 'Practice a Game Day for Coaches';
export const COACHES_DESCRIPTION =
  'Short practice runs for coaches: put a live stream on your game page, share one camera between teams, and fix it when something goes wrong.';

/** Public pages worth listing for search engines. */
export const SITEMAP_PATHS: readonly string[] = [
  '/',
  '/schools',
  COACHES_PATH,
  `${COACHES_PATH}/one-game-night`,
  `${COACHES_PATH}/three-teams-one-camera`,
  GUIDE_PATH,
  '/privacy',
  '/terms',
  '/sms',
];

/**
 * Signed-in areas, team watch pages, private watch links, checkout, tests and
 * demos. Team watch pages also carry noindex (see isTeamPagePath).
 */
export const NO_CRAWL_PATHS: readonly string[] = [
  '/direct/',
  '/lite/',
  '/watch/',
  '/game/',
  '/account',
  '/owners/',
  '/superadmin',
  '/announcements',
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

/** Metadata for pages that show a team's or a kid's game: never in search, on any host. */
export const NOINDEX_METADATA = { robots: { index: false, follow: false } } as const;
export const NOINDEX_HEADER_VALUE = 'noindex, nofollow';

/** First path segments of pages that show a team's games or streams. */
export const TEAM_PAGE_SEGMENTS: readonly string[] = ['direct', 'lite', 'watch', 'stream', 'play', 'game', 'tchs'];

/**
 * Every fixed first path segment the app serves (top-level folders, including
 * those inside route groups such as (admin) and (public)). A two-segment path
 * whose first segment is not here is the /<org>/<team> watch page.
 * A unit test checks this list against the app folder.
 */
export const KNOWN_TOP_LEVEL_SEGMENTS: readonly string[] = [
  'account',
  'announcements',
  'api',
  'checkout',
  'coaches',
  'console',
  'coupons',
  'demo',
  'direct',
  'forgot-password',
  'game',
  'guides',
  'legal',
  'lite',
  'login',
  'mfa',
  'owners',
  'play',
  'poc',
  'privacy',
  'purchases',
  'reset-password',
  'revenue',
  'schools',
  'settings',
  'sms',
  'stream',
  'superadmin',
  'tchs',
  'terms',
  'test',
  'test-player',
  'theme-demo',
  'verify',
  'verify-access',
  'watch',
];

/** True for any page that shows a team's or a kid's game: these stay out of search on every host. */
export function isTeamPagePath(pathname: string): boolean {
  const segments = String(pathname ?? '')
    .split('?')[0]
    .split('/')
    .filter(Boolean)
    .map((seg) => seg.toLowerCase());
  if (segments.length === 0) return false;
  if (TEAM_PAGE_SEGMENTS.includes(segments[0])) return true;
  // /<org>/<team>: the catch-all team page at the root.
  return segments.length === 2 && !KNOWN_TOP_LEVEL_SEGMENTS.includes(segments[0]) && !/^[_.]/.test(segments[0]);
}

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

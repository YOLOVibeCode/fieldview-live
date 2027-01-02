import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  COACHES_DESCRIPTION,
  COACHES_PATH,
  COACHES_TITLE,
  CRAWL_EXCEPTIONS,
  GUIDE_DESCRIPTION,
  GUIDE_PATH,
  GUIDE_TITLE,
  KNOWN_TOP_LEVEL_SEGMENTS,
  NO_CRAWL_PATHS,
  SEO_DESCRIPTION,
  SEO_TITLE,
  SITE_NAME,
  SITE_URL,
  SITEMAP_PATHS,
  guideJsonLd,
  isIndexable,
  isTeamPagePath,
  jsonLdScript,
  pageMetadata,
  robotsFor,
  sitemapFor,
  softwareApplicationJsonLd,
} from '../seo';

const APP_DIR = path.resolve(__dirname, '../../app');
const NOW = new Date('2026-12-10T00:00:00Z');

function rule(robots: ReturnType<typeof robotsFor>) {
  const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
  return rules[0];
}

function asList(v: string | string[] | undefined): string[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

describe('isIndexable', () => {
  it('opens only production on fieldview.live and www', () => {
    expect(isIndexable('production', 'fieldview.live')).toBe(true);
    expect(isIndexable('production', 'www.fieldview.live')).toBe(true);
    expect(isIndexable('production', 'FieldView.Live:443')).toBe(true);
  });

  it('closes every other host on production', () => {
    for (const host of ['uat.fieldview.live', 'dev.fieldview.live', 'api.fieldview.live', 'web-production.up.railway.app', 'localhost:4300', '', null, undefined]) {
      expect(isIndexable('production', host)).toBe(false);
    }
  });

  it('closes UAT, dev and local even if they answer on the production name', () => {
    for (const env of ['uat', 'dev', 'local', 'unknown'] as const) {
      expect(isIndexable(env, 'fieldview.live')).toBe(false);
    }
  });
});

describe('robotsFor', () => {
  it('lets search engines into production, points at the sitemap and keeps private areas out', () => {
    const robots = robotsFor('production', 'fieldview.live');
    expect(robots.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    const r = rule(robots);
    expect(asList(r.allow)).toContain('/');
    expect(asList(r.allow)).toContain('/owners/register');
    for (const p of ['/owners/', '/account', '/stream/', '/checkout/', '/api/', '/superadmin', '/test', '/poc/']) {
      expect(asList(r.disallow)).toContain(p);
    }
  });

  it('shuts UAT and other hosts out completely', () => {
    for (const [env, host] of [
      ['uat', 'uat.fieldview.live'],
      ['dev', 'dev.fieldview.live'],
      ['production', 'web-production.up.railway.app'],
    ] as const) {
      const robots = robotsFor(env, host);
      expect(robots.sitemap).toBeUndefined();
      expect(asList(rule(robots).disallow)).toEqual(['/']);
      expect(asList(rule(robots).allow)).toEqual([]);
    }
  });
});

describe('sitemapFor', () => {
  it('lists the public pages with absolute production URLs', () => {
    const urls = sitemapFor('production', 'www.fieldview.live', NOW).map((e) => e.url);
    expect(urls).toEqual(SITEMAP_PATHS.map((p) => (p === '/' ? `${SITE_URL}/` : `${SITE_URL}${p}`)));
    expect(urls).toContain(`${SITE_URL}${GUIDE_PATH}`);
  });

  it('is empty off production', () => {
    expect(sitemapFor('uat', 'uat.fieldview.live', NOW)).toEqual([]);
    expect(sitemapFor('production', 'uat.fieldview.live', NOW)).toEqual([]);
  });

  it('only lists pages that exist and that robots.txt does not block', () => {
    for (const p of SITEMAP_PATHS) {
      // Practice runs share one dynamic page.
      const folder = p.startsWith(`${COACHES_PATH}/`) ? `${COACHES_PATH}/[demo]` : p;
      const file = path.join(APP_DIR, folder, 'page.tsx');
      expect(existsSync(file), `${p} has a page`).toBe(true);
      const blocked = NO_CRAWL_PATHS.some((d) => p.startsWith(d)) && !CRAWL_EXCEPTIONS.includes(p);
      expect(blocked, `${p} is not blocked`).toBe(false);
    }
  });

  it('keeps sign-in, checkout and the recipient agreement out of the sitemap', () => {
    for (const p of ['/owners/login', '/owners/register', '/login', '/legal/recipient-agreement']) {
      expect(SITEMAP_PATHS).not.toContain(p);
    }
  });
});

describe('search snippets', () => {
  it('fit in Google results', () => {
    expect(SEO_TITLE.length).toBeLessThanOrEqual(60);
    expect(SEO_DESCRIPTION.length).toBeLessThanOrEqual(155);
    expect(SEO_DESCRIPTION.length).toBeGreaterThanOrEqual(70);
    expect(`${GUIDE_TITLE} | ${SITE_NAME}`.length).toBeLessThanOrEqual(60);
    expect(GUIDE_DESCRIPTION.length).toBeLessThanOrEqual(155);
    expect(`${COACHES_TITLE} | ${SITE_NAME}`.length).toBeLessThanOrEqual(60);
    expect(COACHES_DESCRIPTION.length).toBeLessThanOrEqual(155);
  });

  it('lead with the phrase people search for', () => {
    expect(SEO_TITLE).toMatch(/^Live Stream Youth Sports/);
    expect(SEO_DESCRIPTION).toMatch(/youth sports/i);
    expect(SEO_DESCRIPTION).toMatch(/Veo/);
  });
});

describe('structured data', () => {
  it('describes the app without inventing a price', () => {
    const ld = JSON.parse(jsonLdScript(softwareApplicationJsonLd())) as Record<string, unknown>;
    expect(ld['@type']).toBe('SoftwareApplication');
    expect(ld.name).toBe(SITE_NAME);
    expect(ld.url).toBe(`${SITE_URL}/`);
    expect(ld.description).toBe(SEO_DESCRIPTION);
    expect(ld).not.toHaveProperty('offers');
  });

  it('marks the guide as an article at its canonical URL', () => {
    const ld = guideJsonLd();
    expect(ld['@type']).toBe('Article');
    expect(ld.headline).toBe(GUIDE_TITLE);
    expect(ld.mainEntityOfPage).toBe(`${SITE_URL}${GUIDE_PATH}`);
  });

  it('cannot close its own script tag', () => {
    const out = jsonLdScript({ text: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('</script>');
    expect(JSON.parse(out)).toEqual({ text: '</script><script>alert(1)</script>' });
  });
});

describe('pageMetadata', () => {
  it('gives a page its own canonical and share card', () => {
    const m = pageMetadata({ path: '/schools', title: 'School games', description: 'For schools.' });
    expect(m.alternates.canonical).toBe('/schools');
    expect(m.openGraph).toMatchObject({ url: '/schools', title: 'School games', description: 'For schools.', siteName: SITE_NAME, type: 'website' });
    expect(m.twitter).toMatchObject({ card: 'summary', title: 'School games' });
  });
});

const TEAM_PAGES = [
  '/direct/tchs',
  '/direct/tchs/soccer-20261212',
  '/lite/tchs',
  '/watch/denton/diablos',
  '/watch/denton/diablos/ABC123',
  '/stream/some-token',
  '/play/playback-id',
  '/game/0b7d5c1e',
  '/tchs',
  '/tchs/update',
  '/denton/diablos',
  '/Denton/Diablos/',
];

const INDEXABLE_PAGES = [
  '/',
  '/schools',
  COACHES_PATH,
  `${COACHES_PATH}/one-game-night`,
  `${COACHES_PATH}/three-teams-one-camera`,
  GUIDE_PATH,
  '/owners/register',
  '/privacy',
  '/terms',
  '/sms',
];

describe('isTeamPagePath', () => {
  it('catches every page that shows a team or a kid game', () => {
    for (const p of TEAM_PAGES) expect(isTeamPagePath(p), p).toBe(true);
  });

  it('leaves the public marketing, sign-up and policy pages alone', () => {
    for (const p of [...INDEXABLE_PAGES, '/owners/login', '/legal/recipient-agreement', '/purchases/abc', '/checkout/x/payment', '/.well-known/apple-app-site-association', '/_next/static/x']) {
      expect(isTeamPagePath(p), p).toBe(false);
    }
  });

  it('knows every fixed top-level folder in the app, so /<org>/<team> is told apart from real pages', () => {
    const entries = readdirSync(APP_DIR, { withFileTypes: true }).filter((e) => e.isDirectory());
    const found = new Set<string>();
    for (const e of entries) {
      if (e.name === '__tests__' || e.name.startsWith('[')) continue;
      if (e.name.startsWith('(')) {
        for (const child of readdirSync(path.join(APP_DIR, e.name), { withFileTypes: true })) {
          if (child.isDirectory() && !child.name.startsWith('[') && child.name !== '__tests__') found.add(child.name);
        }
        continue;
      }
      found.add(e.name);
    }
    expect([...KNOWN_TOP_LEVEL_SEGMENTS].sort()).toEqual([...found].sort());
  });
});

describe('team pages in robots.txt and the sitemap', () => {
  it('disallows the fixed team page prefixes on production', () => {
    const disallow = asList(rule(robotsFor('production', 'fieldview.live')).disallow);
    for (const p of ['/direct/', '/lite/', '/watch/', '/stream/', '/play/', '/game/']) expect(disallow).toContain(p);
  });

  it('keeps every team page out of the sitemap, and every listed page indexable', () => {
    for (const p of SITEMAP_PATHS) expect(isTeamPagePath(p), p).toBe(false);
    for (const p of INDEXABLE_PAGES) {
      const blocked = NO_CRAWL_PATHS.some((d) => p.startsWith(d)) && !CRAWL_EXCEPTIONS.includes(p);
      expect(blocked, `${p} stays crawlable`).toBe(false);
    }
  });
});

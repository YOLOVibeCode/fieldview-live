/**
 * Links to a coach's game pages (direct streams): the address viewers open, built on the
 * site the coach is using, so a link copied on UAT stays on UAT.
 */

/** The public site, for code that runs where there is no browser window. */
const PUBLIC_SITE = 'https://fieldview.live';

/** Encode each path piece, keep `/` between a team page and a game. */
export function directStreamUrl(origin: string, slug: string): string {
  const path = slug
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `${origin.replace(/\/+$/, '')}/direct/${path}`;
}

/** Watch link for a game under a team page (`/direct/stingquinn/20261122-fc-storm`). */
export function directGameUrl(origin: string, parentSlug: string, eventSlug: string): string {
  return directStreamUrl(origin, `${parentSlug}/${eventSlug}`);
}

/** The address the way people read it: no https:// in front. */
export function displayLink(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

/** The site this page is open on (fieldview.live, uat.fieldview.live, …). */
export function currentOrigin(): string {
  return typeof window === 'undefined' ? PUBLIC_SITE : window.location.origin;
}

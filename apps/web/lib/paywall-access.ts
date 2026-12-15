/**
 * Proof of payment for paywalled direct streams.
 *
 * After checkout, the watch link (success page and receipt email) carries the
 * entitlement token as `?access=`. The page saves it, strips it from the
 * address bar, and sends it to the API in a header. The API never unlocks a
 * stream from an email or viewerId, so this token (or the stream admin's JWT)
 * is the only way in.
 *
 * A ticket is saved under the page it was bought for: the team page (`tchs`)
 * or one game (`tchs/<game>`). A ticket opens one game, so buying a second game
 * must not replace the first one's. A game with no ticket of its own uses the
 * team page's, which is how a team-wide ticket (and one saved before tickets
 * were kept per game) still opens the games.
 */

export const ACCESS_TOKEN_HEADER = 'x-fieldview-access';

const storageKey = (streamKey: string) => `fv_access_${streamKey}`;

/** `parent` or `parent/game`, lowercased, from a slug that may be URL-encoded. */
function streamKeyOf(slug: string | null | undefined): string {
  let decoded = slug ?? '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Not encoded; use it as given.
  }
  return decoded.toLowerCase().split('/').filter(Boolean).slice(0, 2).join('/');
}

/**
 * The page a bootstrap URL loads: `parent` or `parent/game`.
 * Handles `/api/direct/<slug or parent%2Fgame>/bootstrap` and
 * `/api/public/direct/<parent>/events/<game>/bootstrap`.
 */
export function streamKeyFromBootstrapUrl(bootstrapUrl: string): string {
  const publicGame = bootstrapUrl.match(/\/direct\/([^/?#]+)\/events\/([^/?#]+)/);
  if (publicGame) return streamKeyOf(`${publicGame[1]}/${publicGame[2]}`);
  const match = bootstrapUrl.match(/\/direct\/([^/?#]+)/);
  return match ? streamKeyOf(match[1]) : '';
}

/** The ticket for this page: its own, or on a game page the team page's. */
export function getAccessToken(streamKey: string): string | null {
  const key = streamKeyOf(streamKey);
  if (!key) return null;
  try {
    const own = localStorage.getItem(storageKey(key));
    if (own || !key.includes('/')) return own;
    return localStorage.getItem(storageKey(key.split('/')[0]!));
  } catch {
    return null;
  }
}

/**
 * Drops this page's own ticket after the server refused it. On a game page the
 * team page's ticket stays: it may be for another game, and the team page
 * judges it itself.
 */
export function clearAccessToken(streamKey: string): void {
  const key = streamKeyOf(streamKey);
  if (!key) return;
  try {
    localStorage.removeItem(storageKey(key));
  } catch {
    // Storage unavailable (private mode); nothing to clear.
  }
}

/**
 * Saves `?access=` from the current link (if any), removes it from the address
 * bar so it isn't shared by accident, and returns the token to use.
 */
export function captureAccessToken(
  streamKey: string,
  location: { href: string; search: string } = window.location,
  history: { replaceState: (data: unknown, unused: string, url: string) => void } = window.history,
): string | null {
  const fromLink = new URLSearchParams(location.search).get('access');
  if (!fromLink) return getAccessToken(streamKey);

  const key = streamKeyOf(streamKey);
  try {
    if (key) localStorage.setItem(storageKey(key), fromLink);
  } catch {
    // Storage unavailable; the token still works for this page view.
  }
  const url = new URL(location.href);
  url.searchParams.delete('access');
  history.replaceState(null, '', url.toString());
  return fromLink;
}

export function accessHeaders(accessToken: string | null, adminJwt?: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  if (accessToken) headers[ACCESS_TOKEN_HEADER] = accessToken;
  if (adminJwt) headers.Authorization = `Bearer ${adminJwt}`;
  return headers;
}

/** The saved entitlement token for a stream key (`parent` or `parent/event`). */
export function accessTokenForSlug(slug: string | null | undefined): string | null {
  return getAccessToken(streamKeyOf(slug));
}

/**
 * The saved entitlement token for the stream a viewer token was issued for.
 * Reads the token's `slug` claim without verifying it: the server verifies both.
 */
export function accessTokenForViewerToken(viewerToken: string | null | undefined): string | null {
  const payload = viewerToken?.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const slug = (JSON.parse(json) as { slug?: unknown }).slug;
    return typeof slug === 'string' ? accessTokenForSlug(slug) : null;
  } catch {
    return null;
  }
}

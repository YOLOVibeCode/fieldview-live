import { describe, expect, it } from 'vitest';

import { isViewerTokenExpired, viewerTokenExpiry, viewerTokenGameId, viewerTokenLapseAt } from '../viewer-token';

const DAY = 24 * 60 * 60;

/** A token shaped like the server's, unsigned: the page only reads it. */
function token(claims: Record<string, unknown>): string {
  const body = btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `h.${body}.s`;
}

describe('viewer-token', () => {
  const issued = 1_800_000_000; // seconds
  const jwt = token({ viewerId: 'v-1', gameId: 'game-real', slug: 'tchs/varsity', iat: issued, exp: issued + DAY });

  it('reads the game the sign-in is for', () => {
    expect(viewerTokenGameId(jwt)).toBe('game-real');
    expect(viewerTokenGameId('not-a-token')).toBeNull();
    expect(viewerTokenGameId(null)).toBeNull();
    expect(viewerTokenGameId(token({ viewerId: 'v-1' }))).toBeNull();
  });

  it('reads when the sign-in runs out', () => {
    expect(viewerTokenExpiry(jwt)).toBe((issued + DAY) * 1000);
    expect(viewerTokenExpiry('garbage')).toBeNull();
  });

  it('is run out a minute before the server would refuse it', () => {
    const expiresAt = (issued + DAY) * 1000;
    expect(isViewerTokenExpired(jwt, expiresAt - 61_000)).toBe(false);
    expect(isViewerTokenExpired(jwt, expiresAt - 59_000)).toBe(true);
    expect(isViewerTokenExpired(jwt, expiresAt + 1)).toBe(true);
  });

  it('uses a very short sign-in for half its life, never treating a new one as run out', () => {
    // Shorter than the minute's margin: dropped on receipt, the page would sign in again
    // at once, get the same length of life, drop it again, and never stop.
    const short = token({ viewerId: 'v-1', gameId: 'game-real', iat: issued, exp: issued + 25 });
    const receivedAt = 5_000_000_000_000; // a device clock that is far off

    expect(viewerTokenLapseAt(short, receivedAt)).toBe(receivedAt + 12_500);
    expect(isViewerTokenExpired(short, receivedAt, receivedAt)).toBe(false);
    expect(isViewerTokenExpired(short, receivedAt + 12_499, receivedAt)).toBe(false);
    expect(isViewerTokenExpired(short, receivedAt + 12_500, receivedAt)).toBe(true);
    // Without a receipt time the same half-life margin is taken off the token's own expiry.
    expect(viewerTokenLapseAt(short)).toBe((issued + 25) * 1000 - 12_500);
  });

  it('never calls a token it cannot read run out (the server decides)', () => {
    expect(isViewerTokenExpired('saved-token')).toBe(false);
    expect(isViewerTokenExpired(null)).toBe(false);
  });

  it('counts a day from when the device got it, so a wrong clock does not end a new sign-in', () => {
    // This phone's clock is three days ahead of the server's.
    const phoneNow = (issued + 3 * DAY) * 1000;
    expect(isViewerTokenExpired(jwt, phoneNow)).toBe(true); // by the clock alone it looks long gone
    expect(isViewerTokenExpired(jwt, phoneNow, phoneNow)).toBe(false); // received just now: good for a day
    expect(viewerTokenLapseAt(jwt, phoneNow)).toBe(phoneNow + DAY * 1000 - 60_000);
    expect(isViewerTokenExpired(jwt, phoneNow + DAY * 1000, phoneNow)).toBe(true);
  });
});

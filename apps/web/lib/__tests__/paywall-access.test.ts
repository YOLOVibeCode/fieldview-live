import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ACCESS_TOKEN_HEADER,
  accessHeaders,
  accessTokenForSlug,
  accessTokenForViewerToken,
  captureAccessToken,
  clearAccessToken,
  getAccessToken,
  streamKeyFromBootstrapUrl,
} from '../paywall-access';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
});

describe('streamKeyFromBootstrapUrl', () => {
  it('reads the team page from a stream bootstrap URL', () => {
    expect(streamKeyFromBootstrapUrl('/api/direct/tchs/bootstrap')).toBe('tchs');
  });

  it('reads the game from an encoded game bootstrap URL', () => {
    expect(streamKeyFromBootstrapUrl(`/api/direct/${encodeURIComponent('TCHS/soccer-jv')}/bootstrap`)).toBe('tchs/soccer-jv');
  });

  it('reads the game from the public game bootstrap URL', () => {
    expect(streamKeyFromBootstrapUrl('/api/public/direct/tchs/events/soccer-jv/bootstrap')).toBe('tchs/soccer-jv');
  });

  it('does not throw on a badly encoded address', () => {
    expect(streamKeyFromBootstrapUrl('/api/direct/tchs%E0/bootstrap')).toBe('tchs%e0');
  });

  it('returns nothing for a URL that names no stream', () => {
    expect(streamKeyFromBootstrapUrl('/api/other')).toBe('');
  });
});

describe('a ticket for each game', () => {
  const link = (path: string, token: string) => ({
    href: `https://fieldview.live/direct/${path}?access=${token}`,
    search: `?access=${token}`,
  });

  it('buying game 2 keeps game 1 ticket on this device', () => {
    captureAccessToken('tchs/game-1', link('tchs/game-1', 'tok-g1'), { replaceState: vi.fn() });
    captureAccessToken('tchs/game-2', link('tchs/game-2', 'tok-g2'), { replaceState: vi.fn() });

    expect(getAccessToken('tchs/game-1')).toBe('tok-g1');
    expect(getAccessToken('tchs/game-2')).toBe('tok-g2');
    expect(getAccessToken('tchs')).toBeNull();
  });

  it("a game with no ticket of its own uses the team page's (a team-wide ticket)", () => {
    store.set('fv_access_tchs', 'tok-team');
    expect(getAccessToken('tchs/game-1')).toBe('tok-team');
  });

  it("the team page never uses a game's ticket", () => {
    store.set('fv_access_tchs/game-1', 'tok-g1');
    expect(getAccessToken('tchs')).toBeNull();
  });

  it("a game page that is refused keeps the team page's ticket", () => {
    store.set('fv_access_tchs', 'tok-team');
    clearAccessToken('tchs/game-2');
    expect(getAccessToken('tchs')).toBe('tok-team');
  });

  it("clearing a game's ticket leaves the other games' tickets", () => {
    store.set('fv_access_tchs/game-1', 'tok-g1');
    store.set('fv_access_tchs/game-2', 'tok-g2');
    clearAccessToken('tchs/game-2');
    expect(getAccessToken('tchs/game-1')).toBe('tok-g1');
    expect(getAccessToken('tchs/game-2')).toBeNull();
  });

  it('matches the address without regard to case or encoding', () => {
    captureAccessToken('TCHS/Game-1', link('TCHS/Game-1', 'tok-g1'), { replaceState: vi.fn() });
    expect(getAccessToken('tchs/game-1')).toBe('tok-g1');
    expect(accessTokenForSlug('tchs%2Fgame-1')).toBe('tok-g1');
  });
});

describe('captureAccessToken', () => {
  it('saves ?access= from the link and strips it from the address bar', () => {
    const replaceState = vi.fn();
    const token = captureAccessToken(
      'tchs',
      { href: 'https://fieldview.live/direct/tchs?access=tok-1&x=2', search: '?access=tok-1&x=2' },
      { replaceState },
    );

    expect(token).toBe('tok-1');
    expect(getAccessToken('tchs')).toBe('tok-1');
    expect(replaceState).toHaveBeenCalledWith(null, '', 'https://fieldview.live/direct/tchs?x=2');
  });

  it('returns the saved token when the link has none', () => {
    store.set('fv_access_tchs', 'tok-saved');
    const replaceState = vi.fn();
    const token = captureAccessToken(
      'tchs',
      { href: 'https://fieldview.live/direct/tchs', search: '' },
      { replaceState },
    );

    expect(token).toBe('tok-saved');
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('keeps tokens per stream', () => {
    store.set('fv_access_other', 'tok-other');
    expect(getAccessToken('tchs')).toBeNull();
  });

  it('clears a token the server rejected', () => {
    store.set('fv_access_tchs', 'tok-old');
    clearAccessToken('tchs');
    expect(getAccessToken('tchs')).toBeNull();
  });

  it('survives storage that throws (private mode)', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
        removeItem: () => {
          throw new Error('denied');
        },
      },
    });
    const token = captureAccessToken(
      'tchs',
      { href: 'https://fieldview.live/direct/tchs?access=tok-1', search: '?access=tok-1' },
      { replaceState: vi.fn() },
    );
    expect(token).toBe('tok-1');
  });
});

describe('accessHeaders', () => {
  it('sends the access token and the admin token when present', () => {
    expect(accessHeaders('tok-1', 'jwt-1')).toEqual({
      [ACCESS_TOKEN_HEADER]: 'tok-1',
      Authorization: 'Bearer jwt-1',
    });
  });

  it('sends nothing for an anonymous viewer', () => {
    expect(accessHeaders(null, null)).toEqual({});
  });
});

describe('ticket lookup for chat and scoreboard writes', () => {
  const jwtFor = (claims: object) =>
    `header.${btoa(JSON.stringify(claims)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.sig`;

  it("finds the game's ticket, or the team page's, from a stream or game slug", () => {
    store.set('fv_access_tchs', 'ticket-team');
    store.set('fv_access_tchs/final', 'ticket-final');
    expect(accessTokenForSlug('tchs')).toBe('ticket-team');
    expect(accessTokenForSlug('TCHS/final')).toBe('ticket-final');
    expect(accessTokenForSlug('tchs%2Ffinal')).toBe('ticket-final');
    expect(accessTokenForSlug('tchs/semi')).toBe('ticket-team');
    expect(accessTokenForSlug('other')).toBeNull();
    expect(accessTokenForSlug(null)).toBeNull();
  });

  it("finds the ticket for the stream a viewer token was issued for", () => {
    store.set('fv_access_tchs/final', 'ticket-final');
    store.set('fv_access_tchs', 'ticket-team');
    expect(accessTokenForViewerToken(jwtFor({ slug: 'tchs/final', viewerId: 'v' }))).toBe('ticket-final');
    expect(accessTokenForViewerToken(jwtFor({ slug: 'tchs/semi', viewerId: 'v' }))).toBe('ticket-team');
    expect(accessTokenForViewerToken(jwtFor({ slug: 'other' }))).toBeNull();
    expect(accessTokenForViewerToken('not-a-jwt')).toBeNull();
    expect(accessTokenForViewerToken(null)).toBeNull();
  });
});

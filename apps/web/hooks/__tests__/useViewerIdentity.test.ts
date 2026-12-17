import { renderHook, act } from '@testing-library/react';
import { useViewerIdentity } from '../useViewerIdentity';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const STORAGE_KEY = 'fieldview_viewer_identity';

// Simple localStorage mock
const storageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(globalThis, 'localStorage', { value: storageMock, writable: true });

describe('useViewerIdentity', () => {
  beforeEach(() => {
    storageMock.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Initialization', () => {
    it('should initialize as not unlocked', () => {
      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test' })
      );
      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.token).toBeNull();
      expect(result.current.viewerId).toBeNull();
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('should load saved identity from localStorage', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          viewerToken: 'saved-token',
          gameId: 'game-1',
          viewerId: 'viewer-1',
        })
      );

      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test' })
      );

      expect(result.current.isUnlocked).toBe(true);
      expect(result.current.token).toBe('saved-token');
      expect(result.current.viewerId).toBe('viewer-1');
    });

    it('should NOT load identity for a different gameId', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          viewerToken: 'saved-token',
          gameId: 'game-1',
          viewerId: 'viewer-1',
        })
      );

      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-2', slug: 'test2' })
      );

      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.token).toBeNull();
    });

    it('should not load identity when gameId is null', () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          viewerToken: 'saved-token',
          gameId: 'game-1',
          viewerId: 'viewer-1',
        })
      );

      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: null, slug: 'test' })
      );

      expect(result.current.isUnlocked).toBe(false);
    });
  });

  describe('setExternalIdentity', () => {
    it('should set viewer state and persist to localStorage', () => {
      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test' })
      );

      act(() => {
        result.current.setExternalIdentity({
          viewerToken: 'ext-token-123',
          viewerId: 'ext-viewer-1',
          displayName: 'Admin User',
          gameId: 'game-1',
          email: 'admin@test.fieldview.live',
        });
      });

      expect(result.current.isUnlocked).toBe(true);
      expect(result.current.token).toBe('ext-token-123');
      expect(result.current.viewerId).toBe('ext-viewer-1');

      // Verify localStorage was updated
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      expect(saved.viewerToken).toBe('ext-token-123');
      expect(saved.viewerId).toBe('ext-viewer-1');
      expect(saved.gameId).toBe('game-1');
      expect(saved.email).toBe('admin@test.fieldview.live');
    });

    it('should work without email', () => {
      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test' })
      );

      act(() => {
        result.current.setExternalIdentity({
          viewerToken: 'anon-token',
          viewerId: 'anon-viewer-1',
          displayName: 'Guest 1234',
          gameId: 'game-1',
        });
      });

      expect(result.current.isUnlocked).toBe(true);
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      expect(saved.email).toBe('');
    });
  });

  describe('unlock', () => {
    it('should set error when no gameId or slug', async () => {
      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: null })
      );

      await act(async () => {
        await result.current.unlock({
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
        }).catch(() => {/* expected */});
      });

      expect(result.current.error).toBe('No game or stream available');
    });

    it('should call API and set state on success', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          viewerToken: 'new-token',
          viewer: { id: 'v-123' },
          gameId: 'game-1',
        }),
      }) as any;

      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test-slug' })
      );

      await act(async () => {
        await result.current.unlock({
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
        });
      });

      expect(result.current.isUnlocked).toBe(true);
      expect(result.current.token).toBe('new-token');
      expect(result.current.viewerId).toBe('v-123');
      expect(result.current.isLoading).toBe(false);
    });

    it('should handle API error', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: { code: 'NOT_FOUND', message: 'Stream not found' } }),
      }) as any;

      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test' })
      );

      await act(async () => {
        try {
          await result.current.unlock({
            email: 'test@example.com',
            firstName: 'Test',
            lastName: 'User',
          });
        } catch {
          // expected
        }
      });

      // The server's own sentence: it says what the viewer can do about it.
      expect(result.current.error).toBe('Stream not found');
      expect(result.current.isUnlocked).toBe(false);
    });

    it('says why a name was refused, in the server\'s words', async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            code: 'BAD_REQUEST',
            message: 'That name is kept for the coach. Pick another one.',
            details: { reason: 'name_reserved' },
          },
        }),
      }) as any;

      const { result } = renderHook(() => useViewerIdentity({ gameId: 'game-1', slug: 'test' }));

      await act(async () => {
        await result.current.unlock({ email: 'fan@example.com', firstName: 'Coach', lastName: '' }).catch(() => {});
      });

      expect(result.current.error).toBe('That name is kept for the coach. Pick another one.');
      expect(result.current.isUnlocked).toBe(false);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    it('keeps the general wording when the server has nothing useful to say', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: { code: 'BAD_REQUEST', message: 'Validation failed' } }),
      }) as any;

      const { result } = renderHook(() => useViewerIdentity({ gameId: 'game-1', slug: 'test' }));

      await act(async () => {
        await result.current.unlock({ email: 'fan@example.com', firstName: 'Pat', lastName: '' }).catch(() => {});
      });

      expect(result.current.error).toBe('Something was wrong with the request. Please check your input.');
    });
  });

  describe('Logout Sync', () => {
    it('should reset state when fieldview_viewer_logout is dispatched', () => {
      storageMock.setItem(
        STORAGE_KEY,
        JSON.stringify({
          email: 'test@example.com',
          firstName: 'Test',
          lastName: 'User',
          viewerToken: 'saved-token',
          gameId: 'game-1',
          viewerId: 'viewer-1',
        })
      );

      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test' })
      );

      expect(result.current.isUnlocked).toBe(true);
      expect(result.current.token).toBe('saved-token');
      expect(result.current.viewerId).toBe('viewer-1');

      act(() => {
        window.dispatchEvent(new CustomEvent('fieldview_viewer_logout'));
      });

      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.token).toBeNull();
      expect(result.current.viewerId).toBeNull();
    });

    it('should handle logout when already not unlocked', () => {
      const { result } = renderHook(() =>
        useViewerIdentity({ gameId: 'game-1', slug: 'test' })
      );

      expect(result.current.isUnlocked).toBe(false);

      act(() => {
        window.dispatchEvent(new CustomEvent('fieldview_viewer_logout'));
      });

      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.token).toBeNull();
    });
  });

  describe('A sign-in that has run out', () => {
    const DAY_S = 24 * 60 * 60;
    const jwt = (claims: Record<string, unknown>) =>
      `h.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.s`;
    const save = (viewerToken: string, extra: Record<string, unknown> = {}) =>
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ email: 'pat@example.com', firstName: 'Pat', lastName: '', viewerToken, gameId: 'game-1', viewerId: 'viewer-1', ...extra }),
      );

    afterEach(() => {
      vi.useRealTimers();
    });

    it('is not used when the page opens (the viewer is signed in again or asked)', () => {
      const nowS = Math.floor(Date.now() / 1000);
      save(jwt({ gameId: 'game-1', iat: nowS - 2 * DAY_S, exp: nowS - DAY_S }));

      const { result } = renderHook(() => useViewerIdentity({ gameId: 'game-1', slug: 'test' }));

      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.token).toBeNull();
    });

    it('is used while it is still good', () => {
      const nowS = Math.floor(Date.now() / 1000);
      const good = jwt({ gameId: 'game-1', iat: nowS - 60, exp: nowS + DAY_S - 60 });
      save(good);

      const { result } = renderHook(() => useViewerIdentity({ gameId: 'game-1', slug: 'test' }));

      expect(result.current.isUnlocked).toBe(true);
      expect(result.current.token).toBe(good);
    });

    it('signs the viewer out on a page left open past its life', () => {
      vi.useFakeTimers();
      const nowS = Math.floor(Date.now() / 1000);
      save(jwt({ gameId: 'game-1', iat: nowS - DAY_S + 600, exp: nowS + 600 })); // ten minutes left

      const { result } = renderHook(() => useViewerIdentity({ gameId: 'game-1', slug: 'test' }));
      expect(result.current.isUnlocked).toBe(true);

      act(() => {
        vi.advanceTimersByTime(8 * 60_000);
      });
      expect(result.current.isUnlocked).toBe(true);

      act(() => {
        vi.advanceTimersByTime(2 * 60_000);
      });
      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.token).toBeNull();
    });

    it('does not end a brand-new sign-in on a phone whose clock is wrong', () => {
      vi.useFakeTimers();
      // The server issued this "three days ago" by this phone's clock.
      const nowS = Math.floor(Date.now() / 1000);
      const fresh = jwt({ gameId: 'game-1', iat: nowS - 3 * DAY_S, exp: nowS - 2 * DAY_S });

      const { result } = renderHook(() => useViewerIdentity({ gameId: 'game-1', slug: 'test' }));
      act(() => {
        result.current.setExternalIdentity({ viewerToken: fresh, viewerId: 'viewer-1', displayName: 'Pat', gameId: 'game-1' });
      });
      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(result.current.isUnlocked).toBe(true);
      expect(result.current.token).toBe(fresh);
    });

    it('dropToken forgets a sign-in the server refused but keeps who the viewer is', () => {
      save('saved-token');
      const { result } = renderHook(() => useViewerIdentity({ gameId: 'game-1', slug: 'test' }));
      expect(result.current.isUnlocked).toBe(true);

      act(() => {
        result.current.dropToken();
      });

      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.token).toBeNull();
      const kept = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      expect(kept.viewerToken).toBeUndefined();
      expect(kept.email).toBe('pat@example.com');
      expect(kept.firstName).toBe('Pat');
    });

    it('saves the game the new sign-in is for, so it still matches after the page is loaded again', async () => {
      // A page with no chat yet: the page knows only a placeholder id; the server made the real game.
      const nowS = Math.floor(Date.now() / 1000);
      const issued = jwt({ gameId: 'game-real', iat: nowS, exp: nowS + DAY_S });
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({ viewerToken: issued, viewer: { id: 'viewer-9' } }),
      });

      const { result } = renderHook(() => useViewerIdentity({ gameId: 'placeholder-hash', slug: 'new-team' }));
      await act(async () => {
        await result.current.unlock({ email: 'pat@example.com', firstName: 'Pat', lastName: '' });
      });

      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').gameId).toBe('game-real');
    });
  });
});

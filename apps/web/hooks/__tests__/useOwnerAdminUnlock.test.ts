import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useOwnerAdminUnlock } from '../useOwnerAdminUnlock';

const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => void store.clear(),
  },
});

describe('useOwnerAdminUnlock', () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('unlocks with the signed-in coach token', async () => {
    store.set('owner_token', 'owner-jwt');
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ token: 'admin-jwt' }),
    });

    const { result } = renderHook(() => useOwnerAdminUnlock('stingquinn'));

    await waitFor(() => expect(result.current.adminToken).toBe('admin-jwt'));
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/direct\/stingquinn\/unlock-admin$/);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer owner-jwt');
  });

  it('does nothing when the coach is not signed in', async () => {
    const { result } = renderHook(() => useOwnerAdminUnlock('stingquinn'));

    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.adminToken).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

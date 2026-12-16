import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlatformAnnouncement } from '@/lib/api-client';

import { usePlatformAnnouncements } from '../usePlatformAnnouncements';

const HOUR = 60 * 60 * 1000;

function announcement(over: Partial<PlatformAnnouncement> = {}): PlatformAnnouncement {
  return {
    id: 'a-1',
    message: 'Scoreboards are back.',
    createdAt: new Date(Date.now() - HOUR).toISOString(),
    expiresAt: new Date(Date.now() + HOUR).toISOString(),
    ...over,
  };
}

describe('usePlatformAnnouncements', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the newest announcement as the banner and lists all of them for the chat', async () => {
    const newest = announcement({ id: 'a-2', message: 'New: per-game chat.' });
    const fetchAnnouncements = vi.fn().mockResolvedValue({ announcements: [newest, announcement()] });

    const { result } = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));

    await waitFor(() => expect(result.current.banner?.id).toBe('a-2'));
    expect(result.current.announcements.map((a) => a.id)).toEqual(['a-2', 'a-1']);
  });

  it('remembers a closed banner on this device, and still lists it in the chat', async () => {
    const fetchAnnouncements = vi.fn().mockResolvedValue({ announcements: [announcement()] });
    const first = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await waitFor(() => expect(first.result.current.banner?.id).toBe('a-1'));

    act(() => first.result.current.dismiss('a-1'));
    expect(first.result.current.banner).toBeNull();
    expect(first.result.current.announcements).toHaveLength(1);
    first.unmount();

    // The page is opened again later.
    const second = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await waitFor(() => expect(second.result.current.announcements).toHaveLength(1));
    expect(second.result.current.banner).toBeNull();
  });

  it('shows the next one after the newest is closed', async () => {
    const fetchAnnouncements = vi
      .fn()
      .mockResolvedValue({ announcements: [announcement({ id: 'a-2' }), announcement({ id: 'a-1' })] });
    const { result } = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await waitFor(() => expect(result.current.banner?.id).toBe('a-2'));

    act(() => result.current.dismiss('a-2'));

    expect(result.current.banner?.id).toBe('a-1');
  });

  it('asks again every minute, so a new announcement reaches an open page', async () => {
    vi.useFakeTimers();
    const fetchAnnouncements = vi
      .fn()
      .mockResolvedValueOnce({ announcements: [] })
      .mockResolvedValue({ announcements: [announcement({ id: 'a-9', message: 'Maintenance at 9 PM.' })] });

    const { result } = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.banner).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(fetchAnnouncements).toHaveBeenCalledTimes(2);
    expect(result.current.banner?.message).toBe('Maintenance at 9 PM.');
  });

  it('asks again when the viewer comes back to the tab', async () => {
    const fetchAnnouncements = vi.fn().mockResolvedValue({ announcements: [] });
    renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await waitFor(() => expect(fetchAnnouncements).toHaveBeenCalledTimes(1));

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(fetchAnnouncements).toHaveBeenCalledTimes(2));
  });

  it('drops one that has run out, even before the server is asked again', async () => {
    const fetchAnnouncements = vi
      .fn()
      .mockResolvedValue({ announcements: [announcement({ expiresAt: new Date(Date.now() - 1000).toISOString() })] });
    const { result } = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await waitFor(() => expect(fetchAnnouncements).toHaveBeenCalled());
    expect(result.current.banner).toBeNull();
    expect(result.current.announcements).toHaveLength(0);
  });

  it('keeps one with no end time until it is ended', async () => {
    const fetchAnnouncements = vi.fn().mockResolvedValue({ announcements: [announcement({ expiresAt: null })] });
    const { result } = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await waitFor(() => expect(result.current.banner?.id).toBe('a-1'));
  });

  it('keeps the page quiet when the list cannot be loaded', async () => {
    const fetchAnnouncements = vi.fn().mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePlatformAnnouncements({ fetchAnnouncements }));
    await waitFor(() => expect(fetchAnnouncements).toHaveBeenCalled());
    expect(result.current.banner).toBeNull();
    expect(result.current.announcements).toEqual([]);
  });

  it('does not ask at all when turned off', () => {
    const fetchAnnouncements = vi.fn().mockResolvedValue({ announcements: [announcement()] });
    renderHook(() => usePlatformAnnouncements({ enabled: false, fetchAnnouncements }));
    expect(fetchAnnouncements).not.toHaveBeenCalled();
  });
});

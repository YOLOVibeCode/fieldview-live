import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ScoreboardChangeRecord } from '@/lib/api/scoreboard/scoreboardChangeApi';

const listeners = new Map<string, (c: ScoreboardChangeRecord) => void>();
vi.mock('@/lib/api/scoreboard/scoreboardApi', () => ({
  onScoreboardChange: (slug: string, fn: (c: ScoreboardChangeRecord) => void) => {
    listeners.set(slug, fn);
    return () => listeners.delete(slug);
  },
}));
const listRecent = vi.fn();
vi.mock('@/lib/api/scoreboard/scoreboardChangeApi', () => ({
  scoreboardChangeClient: { listRecent: (slug: string) => listRecent(slug) },
}));

import { useScoreboardChanges } from '../useScoreboardChanges';

const change = (id: string, editedBy: string): ScoreboardChangeRecord => ({
  id,
  field: 'homeScore',
  fromValue: '0',
  toValue: '1',
  matchClockLabel: '05:00',
  periodLabel: '1st Half',
  editedBy,
  createdAt: '2026-12-04T19:00:00.000Z',
});

beforeEach(() => {
  listeners.clear();
  listRecent.mockReset();
});

describe('useScoreboardChanges', () => {
  it('loads history, then puts live changes from other people on top', async () => {
    listRecent.mockResolvedValue([change('old', 'Coach')]);
    const { result } = renderHook(() => useScoreboardChanges('tchs'));
    await waitFor(() => expect(result.current.changes).toHaveLength(1));

    act(() => listeners.get('tchs')?.(change('new', 'Acel P.')));
    expect(result.current.changes.map((c) => c.id)).toEqual(['new', 'old']);

    act(() => listeners.get('tchs')?.(change('new', 'Acel P.')));
    expect(result.current.changes).toHaveLength(2);
  });

  it('stops listening when the page leaves the game', async () => {
    listRecent.mockResolvedValue([]);
    const { unmount } = renderHook(() => useScoreboardChanges('tchs'));
    await waitFor(() => expect(listeners.has('tchs')).toBe(true));
    unmount();
    expect(listeners.has('tchs')).toBe(false);
  });
});

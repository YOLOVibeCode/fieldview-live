/** The schedule page: the team's name, a way back to its stream, the games, and no video. */

import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '@/lib/api-client';

import { TeamSchedulePage } from '../TeamSchedulePage';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('@/lib/api-client', () => ({ apiRequest: vi.fn() }));
const api = vi.mocked(apiRequest);

async function show() {
  render(<TeamSchedulePage parentSlug="tchs" />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('TeamSchedulePage', () => {
  it("names the team and links back to its stream without bouncing to a live game", async () => {
    api.mockResolvedValue({ games: [], nextCursor: null, seasonPass: null });
    await show();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('TCHS');
    expect(screen.getByTestId('link-team-stream')).toHaveAttribute('href', '/direct/tchs?all=1');
    expect(document.querySelector('video')).toBeNull();
  });

  it('says so when nothing is on the schedule', async () => {
    api.mockResolvedValue({ games: [], nextCursor: null, seasonPass: null });
    await show();

    expect(screen.getByTestId('schedule-empty')).toHaveTextContent('No games on the schedule yet.');
  });
});

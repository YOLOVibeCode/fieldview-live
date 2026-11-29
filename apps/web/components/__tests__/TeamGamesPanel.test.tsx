import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/lib/api-client';

import { TeamGamesPanel } from '../TeamGamesPanel';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    ownerTeamGames: vi.fn(),
    createOwnerTeamGame: vi.fn(),
  },
}));

const listGames = vi.mocked(apiClient.ownerTeamGames);
const createGame = vi.mocked(apiClient.createOwnerTeamGame);

describe('TeamGamesPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    listGames.mockResolvedValue({ games: [] });
    createGame.mockResolvedValue({
      game: {
        id: 'game-1',
        eventSlug: '20261122-fc-storm',
        title: 'Sting vs FC Storm',
        scheduledStartAt: '2026-11-22T16:00:00.000Z',
        status: 'active',
        scoreboardHomeTeam: 'Sting',
        scoreboardAwayTeam: 'FC Storm',
      },
    });
  });

  it('adds a game and lists its watch link', async () => {
    render(<TeamGamesPanel teamPageId="page-1" teamSlug="stingquinn" ownerToken="jwt" />);

    await waitFor(() => {
      expect(screen.getByTestId('empty-team-games-stingquinn')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('input-opponent-stingquinn'), {
      target: { value: 'FC Storm' },
    });
    fireEvent.change(screen.getByTestId('input-kickoff-stingquinn'), {
      target: { value: '2026-11-22T10:00' },
    });

    listGames.mockResolvedValue({
      games: [
        {
          id: 'game-1',
          eventSlug: '20261122-fc-storm',
          title: 'Sting vs FC Storm',
          scheduledStartAt: '2026-11-22T16:00:00.000Z',
          status: 'active',
          scoreboardHomeTeam: 'Sting',
          scoreboardAwayTeam: 'FC Storm',
        },
      ],
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(createGame).toHaveBeenCalledWith(
        'jwt',
        'page-1',
        expect.objectContaining({ opponent: 'FC Storm', home: true })
      );
    });
    expect(screen.getByTestId('row-game-20261122-fc-storm')).toHaveTextContent('Sting vs FC Storm');
    expect(screen.getByTestId('link-direct-stingquinn/20261122-fc-storm')).toHaveAttribute(
      'href',
      `${window.location.origin}/direct/stingquinn/20261122-fc-storm`
    );
  });
});

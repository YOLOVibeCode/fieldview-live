import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/lib/api-client';

import { TeamGamesPanel } from '../TeamGamesPanel';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    ownerTeamGames: vi.fn(),
    createOwnerTeamGame: vi.fn(),
    updateOwnerTeamGame: vi.fn(),
    cancelOwnerTeamGame: vi.fn(),
  },
}));

const listGames = vi.mocked(apiClient.ownerTeamGames);
const createGame = vi.mocked(apiClient.createOwnerTeamGame);
const updateGame = vi.mocked(apiClient.updateOwnerTeamGame);
const cancelGame = vi.mocked(apiClient.cancelOwnerTeamGame);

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
          // Far ahead, so it stays an upcoming game whenever this runs.
          scheduledStartAt: '2099-11-22T16:00:00.000Z',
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

function row(slug: string, startsAt: string, over: Record<string, unknown> = {}) {
  return {
    id: `id-${slug}`,
    eventSlug: slug,
    title: `Game ${slug}`,
    scheduledStartAt: startsAt,
    status: 'active',
    scoreboardHomeTeam: 'Sting',
    scoreboardAwayTeam: 'Rovers',
    ...over,
  };
}

const FUTURE_A = '2099-03-01T16:00:00.000Z';
const FUTURE_B = '2099-04-01T16:00:00.000Z';
const OLD_A = '2020-03-01T16:00:00.000Z';
const OLD_B = '2020-04-01T16:00:00.000Z';

describe('TeamGamesPanel schedule', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    updateGame.mockResolvedValue({ game: row('x', FUTURE_A) });
    cancelGame.mockResolvedValue({ game: row('x', FUTURE_A) });
  });

  async function open(games: ReturnType<typeof row>[]) {
    listGames.mockResolvedValue({ games });
    render(<TeamGamesPanel teamPageId="page-1" teamSlug="stingquinn" ownerToken="jwt" />);
    await waitFor(() => expect(listGames).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
  }

  it('lists upcoming games soonest first and tucks past games away', async () => {
    await open([row('later', FUTURE_B), row('old', OLD_A), row('soon', FUTURE_A)]);

    const rows = screen.getByTestId('list-team-games-stingquinn').querySelectorAll('[data-testid^="row-game-"]');
    expect(Array.from(rows).map((r) => r.getAttribute('data-testid'))).toEqual(['row-game-soon', 'row-game-later']);
    expect(screen.queryByTestId('row-game-old')).not.toBeInTheDocument();
    expect(screen.getByTestId('btn-toggle-past-games-stingquinn')).toHaveTextContent('Past games (1)');
  });

  it('shows past games newest first when asked', async () => {
    await open([row('older', OLD_A), row('newer', OLD_B)]);

    fireEvent.click(screen.getByTestId('btn-toggle-past-games-stingquinn'));

    const rows = screen.getByTestId('list-past-games-stingquinn').querySelectorAll('[data-testid^="row-game-"]');
    expect(Array.from(rows).map((r) => r.getAttribute('data-testid'))).toEqual(['row-game-newer', 'row-game-older']);
  });

  it('counts a game with an end time in the past as past, however long it ran', async () => {
    await open([row('done', '2099-01-01T10:00:00.000Z', { scheduledEndAt: '2020-01-01T10:00:00.000Z' })]);

    expect(screen.queryByTestId('row-game-done')).not.toBeInTheDocument();
  });

  it('adds a game with the end, stream link and colors', async () => {
    createGame.mockResolvedValue({ game: row('new', FUTURE_A) });
    await open([]);

    fireEvent.change(screen.getByTestId('input-opponent-stingquinn'), { target: { value: 'Rovers' } });
    fireEvent.change(screen.getByTestId('input-kickoff-stingquinn'), { target: { value: '2099-03-01T10:00' } });
    fireEvent.change(screen.getByTestId('input-ends-stingquinn'), { target: { value: '2099-03-01T12:00' } });
    fireEvent.change(screen.getByTestId('input-stream-url-stingquinn'), { target: { value: 'https://s.example.com/a.m3u8' } });
    fireEvent.click(screen.getByTestId('checkbox-colors-stingquinn'));
    fireEvent.change(screen.getByTestId('input-home-color-stingquinn'), { target: { value: '#111111' } });
    fireEvent.change(screen.getByTestId('input-away-accent-stingquinn'), { target: { value: '#222222' } });

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
      await Promise.resolve();
    });

    expect(createGame).toHaveBeenCalledWith(
      'jwt',
      'page-1',
      expect.objectContaining({
        opponent: 'Rovers',
        home: true,
        streamUrl: 'https://s.example.com/a.m3u8',
        homeColor: '#111111',
        awayAccent: '#222222',
        homeAccent: expect.any(String),
        awayColor: expect.any(String),
      })
    );
    const sent = createGame.mock.calls[0]![2];
    expect(typeof sent.endsAt).toBe('string');
  });

  it('sends no colors unless the coach chose to set them', async () => {
    createGame.mockResolvedValue({ game: row('new', FUTURE_A) });
    await open([]);

    fireEvent.change(screen.getByTestId('input-opponent-stingquinn'), { target: { value: 'Rovers' } });
    fireEvent.change(screen.getByTestId('input-kickoff-stingquinn'), { target: { value: '2099-03-01T10:00' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
      await Promise.resolve();
    });

    const sent = createGame.mock.calls[0]![2];
    expect(sent).not.toHaveProperty('homeColor');
    expect(sent).not.toHaveProperty('awayAccent');
  });

  it('fills the form from a game to edit it, and saves only through the update call', async () => {
    await open([row('soon', FUTURE_A, { streamUrl: 'https://s.example.com/old.m3u8', scoreboardHomeColor: '#003366' })]);

    fireEvent.click(screen.getByTestId('btn-edit-game-soon'));

    expect(screen.getByTestId('input-stream-url-stingquinn')).toHaveValue('https://s.example.com/old.m3u8');
    expect(screen.getByTestId('checkbox-colors-stingquinn')).toBeChecked();
    expect(screen.getByTestId('input-home-color-stingquinn')).toHaveValue('#003366');
    expect(screen.getByTestId('btn-add-game-stingquinn')).toHaveTextContent('Save game');

    fireEvent.change(screen.getByTestId('input-stream-url-stingquinn'), { target: { value: 'https://s.example.com/new.m3u8' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
      await Promise.resolve();
    });

    expect(createGame).not.toHaveBeenCalled();
    expect(updateGame).toHaveBeenCalledTimes(1);
    const [, , id, body] = updateGame.mock.calls[0]!;
    expect(id).toBe('id-soon');
    expect(body).toMatchObject({ streamUrl: 'https://s.example.com/new.m3u8', homeColor: '#003366' });
    expect(body).not.toHaveProperty('opponent');
    expect(body).not.toHaveProperty('home');
  });

  it('clears the stream link when it is emptied on an edit', async () => {
    await open([row('soon', FUTURE_A, { streamUrl: 'https://s.example.com/old.m3u8' })]);

    fireEvent.click(screen.getByTestId('btn-edit-game-soon'));
    fireEvent.change(screen.getByTestId('input-stream-url-stingquinn'), { target: { value: '' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
      await Promise.resolve();
    });

    expect(updateGame.mock.calls[0]![3]).toMatchObject({ streamUrl: null });
  });

  it('asks before taking a game off the schedule, and cancels only when told to', async () => {
    await open([row('soon', FUTURE_A)]);

    fireEvent.click(screen.getByTestId('btn-cancel-game-soon'));
    expect(screen.getByTestId('confirm-cancel-game-soon')).toBeInTheDocument();
    expect(cancelGame).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('btn-keep-game-soon'));
    expect(screen.queryByTestId('confirm-cancel-game-soon')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-cancel-game-soon'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-confirm-cancel-game-soon'));
      await Promise.resolve();
    });

    expect(cancelGame).toHaveBeenCalledWith('jwt', 'page-1', 'id-soon');
    expect(listGames.mock.calls.length).toBeGreaterThan(1);
  });
});

describe('TeamGamesPanel prices', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    createGame.mockResolvedValue({ game: row('x', FUTURE_A) });
    updateGame.mockResolvedValue({ game: row('x', FUTURE_A) });
  });

  async function open(games: ReturnType<typeof row>[], canSetPrice: boolean) {
    listGames.mockResolvedValue({ games });
    render(<TeamGamesPanel teamPageId="page-1" teamSlug="stingquinn" ownerToken="jwt" canSetPrice={canSetPrice} />);
    await waitFor(() => expect(listGames).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
  }

  function fillGame() {
    fireEvent.change(screen.getByTestId('input-opponent-stingquinn'), { target: { value: 'FC Storm' } });
    fireEvent.change(screen.getByTestId('input-kickoff-stingquinn'), { target: { value: '2099-03-01T10:00' } });
  }

  it('shows each game as free, paid or following the team page', async () => {
    await open(
      [
        row('a', FUTURE_A, { paywallEnabled: false }),
        row('b', FUTURE_B, { paywallEnabled: true, priceInCents: 550 }),
        row('c', '2099-05-01T16:00:00.000Z'),
      ],
      true
    );
    expect(screen.getByTestId('badge-game-price-a')).toHaveTextContent('Free');
    expect(screen.getByTestId('badge-game-price-b')).toHaveTextContent('$5.50');
    expect(screen.queryByTestId('badge-game-price-c')).not.toBeInTheDocument();
  });

  it('lets an owner make a new game paid', async () => {
    await open([], true);
    fillGame();
    fireEvent.change(screen.getByTestId('dropdown-ticket-stingquinn'), { target: { value: 'paid' } });
    fireEvent.change(screen.getByTestId('input-game-price-stingquinn'), { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
    await waitFor(() => expect(createGame).toHaveBeenCalled());
    expect(createGame.mock.calls[0]![2]).toMatchObject({ paywallEnabled: true, priceInCents: 500 });
  });

  it('lets an owner make a game free', async () => {
    await open([], true);
    fillGame();
    fireEvent.change(screen.getByTestId('dropdown-ticket-stingquinn'), { target: { value: 'free' } });
    fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
    await waitFor(() => expect(createGame).toHaveBeenCalled());
    expect(createGame.mock.calls[0]![2]).toMatchObject({ paywallEnabled: false });
  });

  it('sends no money fields when the owner leaves it on the team page default', async () => {
    await open([], true);
    fillGame();
    fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
    await waitFor(() => expect(createGame).toHaveBeenCalled());
    const body = createGame.mock.calls[0]![2] as Record<string, unknown>;
    expect('paywallEnabled' in body).toBe(false);
    expect('priceInCents' in body).toBe(false);
  });

  it('keeps the button off for a price under $1', async () => {
    await open([], true);
    fillGame();
    fireEvent.change(screen.getByTestId('dropdown-ticket-stingquinn'), { target: { value: 'paid' } });
    fireEvent.change(screen.getByTestId('input-game-price-stingquinn'), { target: { value: '0.5' } });
    expect(screen.getByTestId('btn-add-game-stingquinn')).toBeDisabled();
    expect(screen.getByTestId('error-game-price-stingquinn')).toBeInTheDocument();
  });

  it('shows a manager no price control and never sends one', async () => {
    await open([row('a', FUTURE_A, { paywallEnabled: true, priceInCents: 500 })], false);
    expect(screen.queryByTestId('dropdown-ticket-stingquinn')).not.toBeInTheDocument();
    expect(screen.getByTestId('notice-owner-only-game-price-stingquinn')).toBeInTheDocument();
    expect(screen.getByTestId('badge-game-price-a')).toHaveTextContent('$5.00');
    fillGame();
    fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
    await waitFor(() => expect(createGame).toHaveBeenCalled());
    const body = createGame.mock.calls[0]![2] as Record<string, unknown>;
    expect('paywallEnabled' in body).toBe(false);
    expect('priceInCents' in body).toBe(false);
  });

  it('does not resend an unchanged price when editing a paid game', async () => {
    await open([row('a', FUTURE_A, { paywallEnabled: true, priceInCents: 500 })], true);
    fireEvent.click(screen.getByTestId('btn-edit-game-a'));
    expect(screen.getByTestId('dropdown-ticket-stingquinn')).toHaveValue('paid');
    expect(screen.getByTestId('input-game-price-stingquinn')).toHaveValue(5);
    fireEvent.click(screen.getByTestId('btn-add-game-stingquinn'));
    await waitFor(() => expect(updateGame).toHaveBeenCalled());
    const body = updateGame.mock.calls[0]![3] as Record<string, unknown>;
    expect('paywallEnabled' in body).toBe(false);
    expect('priceInCents' in body).toBe(false);
  });
});

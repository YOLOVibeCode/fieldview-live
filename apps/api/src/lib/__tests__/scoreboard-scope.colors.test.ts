/** A game's board starts with the colors and accents set for that game, else the team page's. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  directStream: { findUnique: vi.fn() },
  directStreamEvent: { findUnique: vi.fn() },
  gameScoreboard: { findFirst: vi.fn(), create: vi.fn() },
}));
vi.mock('../prisma', () => ({ prisma: db }));

import { getOrCreateScopedScoreboard } from '../scoreboard-scope';

const PAGE = {
  id: 'page-1',
  slug: 'tchs',
  sport: 'soccer',
  scoreboardHomeTeam: 'TCHS',
  scoreboardAwayTeam: null,
  scoreboardHomeColor: '#003366',
  scoreboardAwayColor: null,
  scoreboardHomeAccentColor: '#FFCC00',
  scoreboardAwayAccentColor: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  db.directStream.findUnique.mockResolvedValue(PAGE);
  db.gameScoreboard.findFirst.mockResolvedValue(null);
  db.gameScoreboard.create.mockImplementation(({ data }: { data: object }) => Promise.resolve({ id: 'b1', ...data }));
});

describe('seeding a game board', () => {
  it("uses the game's own colors and accents on each side", async () => {
    db.directStreamEvent.findUnique.mockResolvedValue({
      id: 'g1',
      eventSlug: 'g1',
      scoreboardHomeTeam: 'TCHS',
      scoreboardAwayTeam: 'Rovers',
      scoreboardHomeColor: '#111111',
      scoreboardHomeAccentColor: '#222222',
      scoreboardAwayColor: '#333333',
      scoreboardAwayAccentColor: '#444444',
    });

    await getOrCreateScopedScoreboard('tchs/g1');

    expect(db.gameScoreboard.create.mock.calls[0][0].data).toMatchObject({
      homeJerseyColor: '#111111',
      homeHighlightColor: '#222222',
      awayJerseyColor: '#333333',
      awayHighlightColor: '#444444',
    });
  });

  it("falls back to the team page's colors and accents", async () => {
    db.directStreamEvent.findUnique.mockResolvedValue({ id: 'g1', eventSlug: 'g1' });

    await getOrCreateScopedScoreboard('tchs/g1');

    expect(db.gameScoreboard.create.mock.calls[0][0].data).toMatchObject({
      homeJerseyColor: '#003366',
      homeHighlightColor: '#FFCC00',
    });
  });

  it('seeds the team page board with its own accents', async () => {
    await getOrCreateScopedScoreboard('tchs');

    expect(db.gameScoreboard.create.mock.calls[0][0].data).toMatchObject({ homeHighlightColor: '#FFCC00' });
  });
});

describe('two requests opening a new game page at once', () => {
  it('uses the board the other request just made instead of failing', async () => {
    db.directStreamEvent.findUnique.mockResolvedValue({ id: 'g1', eventSlug: 'g1' });
    const made = { id: 'board-from-first-request', directStreamEventId: 'g1', homeScore: 0, awayScore: 0 };
    db.gameScoreboard.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(made);
    db.gameScoreboard.create.mockRejectedValue(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));

    const scoped = await getOrCreateScopedScoreboard('tchs/g1');

    expect(scoped.scoreboard).toBe(made);
    expect(db.gameScoreboard.findFirst).toHaveBeenLastCalledWith({ where: { directStreamEventId: 'g1' } });
  });

  it('still fails on any other database error', async () => {
    db.directStreamEvent.findUnique.mockResolvedValue({ id: 'g1', eventSlug: 'g1' });
    db.gameScoreboard.create.mockRejectedValue(Object.assign(new Error('connection lost'), { code: 'P1001' }));

    await expect(getOrCreateScopedScoreboard('tchs/g1')).rejects.toThrow('connection lost');
  });
});


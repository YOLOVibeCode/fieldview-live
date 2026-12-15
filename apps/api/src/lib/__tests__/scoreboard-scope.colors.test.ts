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

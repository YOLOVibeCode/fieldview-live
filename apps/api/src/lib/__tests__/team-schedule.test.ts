/**
 * The public schedule of a team page: live, upcoming, and past games, past ones an endless list.
 * It tells a parent what is on and what it costs, but never hands out the stream link.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotFoundError } from '../errors';
import { decodeCursor, encodeCursor, listTeamGames } from '../team-schedule';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = new Date('2026-12-18T01:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);

const PAGE = {
  id: 'page-1',
  slug: 'tchs',
  status: 'active',
  paywallEnabled: false,
  priceInCents: 0,
  streamUrl: null as string | null,
  seasonPassEnabled: false,
  seasonPassPriceInCents: null as number | null,
  seasonStartsAt: null as Date | null,
  seasonEndsAt: null as Date | null,
  seasonLabel: null as string | null,
  ownerAccount: { marketplaceSellerKey: 'seller-1', paymentsConnectedAt: new Date('2026-12-01') } as {
    marketplaceSellerKey: string | null;
    paymentsConnectedAt: Date | null;
  } | null,
  scoreboardHomeColor: '#003366',
  scoreboardAwayColor: '#cc0000',
  scoreboardHomeAccentColor: '#ffcc00',
  scoreboardAwayAccentColor: null,
};

function event(id: string, startMs: number | null, over: Record<string, unknown> = {}) {
  return {
    id,
    eventSlug: `game-${id}`,
    title: `Game ${id}`,
    scheduledStartAt: startMs === null ? null : at(startMs),
    scheduledEndAt: null,
    streamUrl: null,
    paywallEnabled: null,
    priceInCents: null,
    scoreboardHomeTeam: 'TCHS',
    scoreboardAwayTeam: 'Rovers',
    scoreboardHomeColor: null,
    scoreboardAwayColor: null,
    scoreboardHomeAccentColor: null,
    scoreboardAwayAccentColor: null,
    ...over,
  };
}

const db = {
  directStream: { findUnique: vi.fn() },
  directStreamEvent: { findMany: vi.fn() },
  gameScoreboard: { findMany: vi.fn() },
};

beforeEach(() => {
  vi.clearAllMocks();
  db.directStream.findUnique.mockResolvedValue(PAGE);
  db.directStreamEvent.findMany.mockResolvedValue([]);
  db.gameScoreboard.findMany.mockResolvedValue([]);
});

const list = (opts: Partial<Parameters<typeof listTeamGames>[2]> = {}) =>
  listTeamGames(db as never, 'tchs', { section: 'upcoming', now: NOW, ...opts });

describe('listTeamGames', () => {
  it('404s for a team page that is not there or is archived', async () => {
    db.directStream.findUnique.mockResolvedValue(null);
    await expect(list()).rejects.toBeInstanceOf(NotFoundError);
    db.directStream.findUnique.mockResolvedValue({ ...PAGE, status: 'archived' });
    await expect(list()).rejects.toBeInstanceOf(NotFoundError);
  });

  it('only asks for active, listed games that have a start, in the right order per section', async () => {
    await list({ section: 'upcoming' });
    await list({ section: 'past' });

    const [up, past] = db.directStreamEvent.findMany.mock.calls.map(([q]) => q);
    expect(up.where.AND).toEqual(
      expect.arrayContaining([{ status: 'active' }, { scheduledStartAt: { not: null } }]),
    );
    expect(JSON.stringify(up.where)).toContain('"listed":{"not":false}');
    expect(up.orderBy).toEqual([{ scheduledStartAt: 'asc' }, { id: 'asc' }]);
    expect(past.orderBy).toEqual([{ scheduledStartAt: 'desc' }, { id: 'desc' }]);
  });

  it('never returns the stream link, only whether there is one', async () => {
    db.directStreamEvent.findMany.mockResolvedValue([
      event('1', -10 * MIN, { streamUrl: 'https://secret.example.com/live.m3u8' }),
    ]);

    const { games } = await list({ section: 'live' });

    expect(JSON.stringify(games)).not.toContain('secret.example.com');
    expect(games[0]).toMatchObject({ hasStream: true, state: 'live' });
  });

  it('says starting soon when a game is on but has no stream yet', async () => {
    db.directStreamEvent.findMany.mockResolvedValue([event('1', -10 * MIN)]);

    const { games } = await list({ section: 'live' });

    expect(games[0]).toMatchObject({ hasStream: false, state: 'starting_soon' });
  });

  it("is live on the team page's stream when the game has no link of its own", async () => {
    db.directStream.findUnique.mockResolvedValue({ ...PAGE, streamUrl: 'https://team-secret.example.com/live.m3u8' });
    db.directStreamEvent.findMany.mockResolvedValue([event('1', -10 * MIN)]);

    const { games } = await list({ section: 'live' });

    expect(games[0]).toMatchObject({ hasStream: true, state: 'live' });
    expect(JSON.stringify(games)).not.toContain('team-secret.example.com');
  });

  it("gives each game its link, names, colors, with the team page's as fallback", async () => {
    db.directStreamEvent.findMany.mockResolvedValue([
      event('1', 2 * HOUR, { scoreboardAwayColor: '#00ff00', scoreboardAwayAccentColor: '#0000ff' }),
    ]);

    const { games } = await list();

    expect(games[0]).toMatchObject({
      slug: 'game-1',
      path: '/direct/tchs/game-1',
      homeTeam: 'TCHS',
      awayTeam: 'Rovers',
      homeColor: '#003366',
      homeAccent: '#ffcc00',
      awayColor: '#00ff00',
      awayAccent: '#0000ff',
    });
  });

  it('shows free or paid, and the price, from the game or else the team page', async () => {
    db.directStream.findUnique.mockResolvedValue({ ...PAGE, paywallEnabled: true, priceInCents: 300 });
    db.directStreamEvent.findMany.mockResolvedValue([
      event('1', HOUR),
      event('2', 2 * HOUR, { paywallEnabled: false }),
      event('3', 3 * HOUR, { paywallEnabled: true, priceInCents: 500 }),
    ]);

    const { games } = await list();

    expect(games.map((g) => [g.paid, g.priceInCents])).toEqual([
      [true, 300],
      [false, 0],
      [true, 500],
    ]);
  });

  it('attaches the live score for games that have a board', async () => {
    db.directStreamEvent.findMany.mockResolvedValue([event('1', -10 * MIN)]);
    db.gameScoreboard.findMany.mockResolvedValue([{ directStreamEventId: '1', homeScore: 2, awayScore: 1 }]);

    const { games } = await list({ section: 'live' });

    expect(games[0]!.score).toEqual({ home: 2, away: 1 });
  });

  it('offers the season pass with the schedule while the coach can take payments', async () => {
    const end = at(60 * 24 * HOUR);
    const withPass = { ...PAGE, seasonPassEnabled: true, seasonPassPriceInCents: 5000, seasonEndsAt: end, seasonLabel: 'Spring' };
    db.directStream.findUnique.mockResolvedValue(withPass);

    expect((await list()).seasonPass).toEqual({ priceInCents: 5000, startsAt: null, endsAt: end.toISOString(), label: 'Spring' });

    db.directStream.findUnique.mockResolvedValue({ ...withPass, ownerAccount: { marketplaceSellerKey: null, paymentsConnectedAt: null } });
    expect((await list()).seasonPass).toBeNull();

    db.directStream.findUnique.mockResolvedValue(PAGE);
    expect((await list()).seasonPass).toBeNull();
  });

  it('pages: asks for one extra row and returns a cursor only when there is more', async () => {
    db.directStreamEvent.findMany.mockResolvedValue([event('1', HOUR), event('2', 2 * HOUR), event('3', 3 * HOUR)]);

    const page = await list({ limit: 2 });

    expect(db.directStreamEvent.findMany.mock.calls[0][0].take).toBe(3);
    expect(page.games.map((g) => g.slug)).toEqual(['game-1', 'game-2']);
    expect(decodeCursor(page.nextCursor!)).toEqual({ t: at(2 * HOUR).toISOString(), id: '2' });

    db.directStreamEvent.findMany.mockResolvedValue([event('1', HOUR)]);
    expect((await list({ limit: 2 })).nextCursor).toBeNull();
  });

  it('continues after a cursor, forward for upcoming and backward for past', async () => {
    const cursor = encodeCursor({ t: at(HOUR).toISOString(), id: 'x' });

    await list({ section: 'upcoming', cursor });
    await list({ section: 'past', cursor });

    const [up, past] = db.directStreamEvent.findMany.mock.calls.map(([q]) => JSON.stringify(q.where));
    expect(up).toContain('"gt"');
    expect(past).toContain('"lt"');
  });

  it('refuses a cursor it does not understand', async () => {
    await expect(list({ cursor: 'not-a-cursor' })).rejects.toThrow(/cursor/i);
  });

  it('caps the page size', async () => {
    await list({ limit: 5000 });
    expect(db.directStreamEvent.findMany.mock.calls[0][0].take).toBe(51);
  });
});

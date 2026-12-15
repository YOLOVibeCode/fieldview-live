import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
  },
}));

import { prisma } from '../prisma';
import { directPurchaseItem, loadDirectPurchaseItem, viewerPurchaseItem } from '../purchase-item';

const streamFind = prisma.directStream.findUnique as unknown as ReturnType<typeof vi.fn>;
const gameFind = prisma.directStreamEvent.findUnique as unknown as ReturnType<typeof vi.fn>;

const team = { slug: 'tchs', title: 'TCHS Soccer' };
const game = { eventSlug: '20261220-rival', title: 'TCHS vs Rival' };

afterEach(() => {
  vi.clearAllMocks();
});

describe('directPurchaseItem', () => {
  it('names the game and opens its page for a one-game ticket', () => {
    expect(directPurchaseItem(team, game)).toEqual({ title: 'TCHS vs Rival', pageKey: 'tchs/20261220-rival' });
  });

  it('names the team page and opens it for a team-wide ticket', () => {
    expect(directPurchaseItem(team)).toEqual({ title: 'TCHS Soccer', pageKey: 'tchs' });
  });

  it('names a season pass and opens the team page', () => {
    expect(directPurchaseItem({ ...team, seasonLabel: '2026–27' }, null, true)).toEqual({
      title: 'TCHS Soccer season pass (2026–27)',
      pageKey: 'tchs',
    });
    expect(directPurchaseItem(team, null, true).title).toBe('TCHS Soccer season pass');
  });

  it("uses the team page's title when the game has none", () => {
    expect(directPurchaseItem(team, { ...game, title: '' }).title).toBe('TCHS Soccer');
  });
});

describe('loadDirectPurchaseItem', () => {
  it('loads the game a ticket was bought for', async () => {
    gameFind.mockResolvedValue({ ...game, directStream: team });
    await expect(loadDirectPurchaseItem({ directStreamId: 'ds-1', directStreamEventId: 'ev-1' })).resolves.toEqual({
      title: 'TCHS vs Rival',
      pageKey: 'tchs/20261220-rival',
    });
    expect(streamFind).not.toHaveBeenCalled();
  });

  it('falls back to the team page when the game is gone', async () => {
    gameFind.mockResolvedValue(null);
    streamFind.mockResolvedValue(team);
    await expect(loadDirectPurchaseItem({ directStreamId: 'ds-1', directStreamEventId: 'ev-gone' })).resolves.toEqual({
      title: 'TCHS Soccer',
      pageKey: 'tchs',
    });
  });

  it('loads the team page for a team-wide ticket', async () => {
    streamFind.mockResolvedValue(team);
    await expect(loadDirectPurchaseItem({ directStreamId: 'ds-1', directStreamEventId: null })).resolves.toEqual({
      title: 'TCHS Soccer',
      pageKey: 'tchs',
    });
    expect(gameFind).not.toHaveBeenCalled();
  });

  it('loads a season pass by its team page', async () => {
    streamFind.mockResolvedValue({ ...team, seasonLabel: 'Spring' });
    await expect(
      loadDirectPurchaseItem({ directStreamId: 'ds-1', directStreamEventId: null, seasonPass: true }),
    ).resolves.toEqual({ title: 'TCHS Soccer season pass (Spring)', pageKey: 'tchs' });
    expect(streamFind.mock.calls[0][0].select).toMatchObject({ seasonLabel: true });
  });

  it('is empty for a purchase that is not for a team page', async () => {
    await expect(loadDirectPurchaseItem({ directStreamId: null })).resolves.toBeNull();
    expect(streamFind).not.toHaveBeenCalled();
    expect(gameFind).not.toHaveBeenCalled();
  });
});

describe('viewerPurchaseItem', () => {
  it('shows a one-game ticket by the game and links to the game page', () => {
    expect(viewerPurchaseItem({ directStream: team, directStreamEvent: game })).toEqual({
      streamTitle: 'TCHS vs Rival',
      streamSlug: 'tchs',
      streamLink: '/direct/tchs/20261220-rival',
    });
  });

  it('shows a team-wide ticket by the team page', () => {
    expect(viewerPurchaseItem({ directStream: team, directStreamEvent: null })).toEqual({
      streamTitle: 'TCHS Soccer',
      streamSlug: 'tchs',
      streamLink: '/direct/tchs',
    });
  });

  it('shows a season pass by the team page and links to it', () => {
    expect(viewerPurchaseItem({ directStream: team, directStreamEvent: null, seasonPass: true })).toEqual({
      streamTitle: 'TCHS Soccer season pass',
      streamSlug: 'tchs',
      streamLink: '/direct/tchs',
    });
  });

  it('keeps older purchases as they were', () => {
    expect(viewerPurchaseItem({ game: { id: 'g-1', title: 'Old game' } })).toEqual({
      streamTitle: 'Old game',
      streamSlug: null,
      streamLink: '/game/g-1',
    });
    expect(viewerPurchaseItem({ channel: { displayName: 'Varsity' } })).toEqual({
      streamTitle: 'Varsity',
      streamSlug: null,
      streamLink: null,
    });
    expect(viewerPurchaseItem({})).toEqual({ streamTitle: 'Unknown', streamSlug: null, streamLink: null });
  });
});

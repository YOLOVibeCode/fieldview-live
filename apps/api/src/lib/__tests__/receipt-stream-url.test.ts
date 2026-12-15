import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
  },
}));

import { prisma } from '../prisma';
import { buildReceiptLink, buildReceiptStreamUrl } from '../receipt-stream-url';

const dsFindUnique = prisma.directStream.findUnique as unknown as ReturnType<typeof vi.fn>;
const gameFindUnique = prisma.directStreamEvent.findUnique as unknown as ReturnType<typeof vi.fn>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('buildReceiptStreamUrl', () => {
  it('returns /direct/{slug} with the access token for direct stream purchases', async () => {
    vi.stubEnv('APP_URL', 'https://fieldview.live');
    dsFindUnique.mockResolvedValue({ slug: 'my-stream' });

    const url = await buildReceiptStreamUrl(
      { directStreamId: 'ds-1', gameId: null },
      'token-abc',
    );

    expect(url).toBe('https://fieldview.live/direct/my-stream?access=token-abc');
  });

  it('returns /stream/{token} for game purchases', async () => {
    vi.stubEnv('APP_URL', 'https://fieldview.live');

    const url = await buildReceiptStreamUrl(
      { directStreamId: null, gameId: 'game-1' },
      'token-abc',
    );

    expect(url).toBe('https://fieldview.live/stream/token-abc');
    expect(dsFindUnique).not.toHaveBeenCalled();
  });

  it('falls back to /stream/{token} when direct stream slug missing', async () => {
    vi.stubEnv('APP_URL', 'https://fieldview.live');
    dsFindUnique.mockResolvedValue(null);

    const url = await buildReceiptStreamUrl(
      { directStreamId: 'ds-missing', gameId: null },
      'token-abc',
    );

    expect(url).toBe('https://fieldview.live/stream/token-abc');
  });

  it('opens the game page for a one-game ticket', async () => {
    vi.stubEnv('APP_URL', 'https://fieldview.live');
    gameFindUnique.mockResolvedValue({
      eventSlug: '20261220-rival',
      title: 'TCHS vs Rival',
      directStream: { slug: 'tchs', title: 'TCHS Soccer' },
    });

    const url = await buildReceiptStreamUrl(
      { directStreamId: 'ds-1', directStreamEventId: 'ev-1', gameId: null },
      'token-abc',
    );

    expect(url).toBe('https://fieldview.live/direct/tchs/20261220-rival?access=token-abc');
  });
});

describe('buildReceiptLink', () => {
  it('names the game a ticket is for', async () => {
    vi.stubEnv('APP_URL', 'https://fieldview.live');
    gameFindUnique.mockResolvedValue({
      eventSlug: '20261220-rival',
      title: 'TCHS vs Rival',
      directStream: { slug: 'tchs', title: 'TCHS Soccer' },
    });

    await expect(
      buildReceiptLink({ directStreamId: 'ds-1', directStreamEventId: 'ev-1', gameId: null }, 'token-abc'),
    ).resolves.toEqual({
      url: 'https://fieldview.live/direct/tchs/20261220-rival?access=token-abc',
      title: 'TCHS vs Rival',
    });
  });

  it('has no title for a purchase that is not for a team page', async () => {
    vi.stubEnv('APP_URL', 'https://fieldview.live');
    await expect(buildReceiptLink({ directStreamId: null, gameId: 'game-1' }, 'token-abc')).resolves.toEqual({
      url: 'https://fieldview.live/stream/token-abc',
    });
  });
});

/** Chat and crowd scoring follow the game's own paywall, and need a ticket for that game. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ entitlement: { findUnique: vi.fn() } }));
vi.mock('../prisma', () => ({ prisma: db }));

import { isPaywalled, requirePaidAccess, type ParticipantContext } from '../stream-participant';

const stream = (paywallEnabled: boolean) =>
  ({
    id: 'ds-1',
    slug: 'tchs',
    paywallEnabled,
    chatEnabled: true,
    allowViewerScoreEdit: true,
    allowViewerNameEdit: true,
    allowAnonymousScoreEdit: false,
  }) as ParticipantContext['stream'];

const game = (paywallEnabled: boolean | null) => ({
  id: 'ev-1',
  paywallEnabled,
  chatEnabled: null,
  allowViewerScoreEdit: null,
  allowViewerNameEdit: null,
});

const ctx = (streamPaid: boolean, eventPaid: boolean | null | undefined): ParticipantContext => ({
  parentSlug: 'tchs',
  stream: stream(streamPaid),
  event: eventPaid === undefined ? null : game(eventPaid),
});

const req = { headers: {} as Record<string, string> };

beforeEach(() => {
  vi.clearAllMocks();
  db.entitlement.findUnique.mockResolvedValue(null);
});

describe('isPaywalled', () => {
  it('follows the team page with no game, or a game that says nothing', () => {
    expect(isPaywalled(ctx(true, undefined))).toBe(true);
    expect(isPaywalled(ctx(true, null))).toBe(true);
    expect(isPaywalled(ctx(false, null))).toBe(false);
  });

  it('lets a game override the team page either way', () => {
    expect(isPaywalled(ctx(true, false))).toBe(false);
    expect(isPaywalled(ctx(false, true))).toBe(true);
  });
});

describe('requirePaidAccess', () => {
  it('asks nothing of anyone on a free game, even on a paid team page', async () => {
    await expect(requirePaidAccess(req, ctx(true, false), 'tok')).resolves.toBeUndefined();
    expect(db.entitlement.findUnique).not.toHaveBeenCalled();
  });

  it('refuses someone without a ticket on a paid game', async () => {
    await expect(requirePaidAccess(req, ctx(false, true), null)).rejects.toThrow(/ticket/i);
  });

  it('accepts a ticket for this game, and refuses one for another game', async () => {
    const ticket = (id: string | null) => ({
      status: 'active',
      validTo: new Date(Date.now() + 60_000),
      purchase: { directStreamId: 'ds-1', directStreamEventId: id },
    });

    db.entitlement.findUnique.mockResolvedValue(ticket('ev-1'));
    await expect(requirePaidAccess(req, ctx(false, true), 'tok')).resolves.toBeUndefined();

    db.entitlement.findUnique.mockResolvedValue(ticket('ev-2'));
    await expect(requirePaidAccess(req, ctx(false, true), 'tok')).rejects.toThrow(/ticket/i);
  });
});

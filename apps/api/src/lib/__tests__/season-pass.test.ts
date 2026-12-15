/**
 * The season pass: one purchase opens every game of a team page until the season ends.
 * Game tickets the buyer already has for this season's games count toward its price.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BadRequestError } from '../errors';
import {
  findActiveSeasonPass,
  saveSeasonPass,
  seasonCreditCents,
  seasonPassAccessUntil,
  seasonPassChargeCents,
  seasonPassOffer,
} from '../season-pass';

const NOW = new Date('2026-12-15T20:00:00.000Z');
const END = new Date('2027-03-01T06:00:00.000Z');
const START = new Date('2026-12-01T06:00:00.000Z');

const stream = (over: Record<string, unknown> = {}) => ({
  id: 'ds-1',
  seasonPassEnabled: true,
  seasonPassPriceInCents: 5000,
  seasonStartsAt: START,
  seasonEndsAt: END,
  seasonLabel: '2026–27 Soccer',
  ...over,
});

const db = {
  viewerIdentity: { findMany: vi.fn() },
  purchase: { aggregate: vi.fn() },
  entitlement: { findFirst: vi.fn(), updateMany: vi.fn() },
  directStream: { update: vi.fn() },
};

beforeEach(() => {
  vi.clearAllMocks();
  db.viewerIdentity.findMany.mockResolvedValue([{ id: 'v-1' }, { id: 'v-2' }]);
  db.purchase.aggregate.mockResolvedValue({ _sum: { amountCents: 0 } });
  db.entitlement.findFirst.mockResolvedValue(null);
  db.entitlement.updateMany.mockResolvedValue({ count: 0 });
  db.directStream.update.mockImplementation(({ data }: { data: object }) => Promise.resolve({ ...stream(), ...data }));
});

describe('seasonPassOffer', () => {
  it('offers the pass with its price, dates and label', () => {
    expect(seasonPassOffer(stream(), NOW)).toEqual({
      priceInCents: 5000,
      startsAt: START.toISOString(),
      endsAt: END.toISOString(),
      label: '2026–27 Soccer',
    });
  });

  it('offers nothing when it is off, has no price, no end, or the season is over', () => {
    expect(seasonPassOffer(stream({ seasonPassEnabled: false }), NOW)).toBeNull();
    expect(seasonPassOffer(stream({ seasonPassPriceInCents: null }), NOW)).toBeNull();
    expect(seasonPassOffer(stream({ seasonPassPriceInCents: 50 }), NOW)).toBeNull();
    expect(seasonPassOffer(stream({ seasonEndsAt: null }), NOW)).toBeNull();
    expect(seasonPassOffer(stream({ seasonEndsAt: new Date('2026-12-15T19:00:00.000Z') }), NOW)).toBeNull();
  });
});

describe('seasonPassChargeCents', () => {
  it('takes the credit off the price', () => {
    expect(seasonPassChargeCents(5000, 1500)).toBe(3500);
    expect(seasonPassChargeCents(5000, 0)).toBe(5000);
  });

  it('never charges less than the $1 minimum', () => {
    expect(seasonPassChargeCents(5000, 4950)).toBe(100);
    expect(seasonPassChargeCents(5000, 9000)).toBe(100);
  });
});

describe('seasonPassAccessUntil', () => {
  it('lasts two hours past the end of the season', () => {
    expect(seasonPassAccessUntil(END).toISOString()).toBe('2027-03-01T08:00:00.000Z');
  });
});

describe('seasonCreditCents', () => {
  it("adds up the buyer's paid game tickets for this season's games, matched by email", async () => {
    db.purchase.aggregate.mockResolvedValue({ _sum: { amountCents: 1500 } });

    const credit = await seasonCreditCents(db as never, {
      directStreamId: 'ds-1',
      email: ' Parent@Example.com ',
      startsAt: START,
      endsAt: END,
    });

    expect(credit).toBe(1500);
    expect(db.viewerIdentity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: { equals: 'Parent@Example.com', mode: 'insensitive' } } }),
    );
    const where = db.purchase.aggregate.mock.calls[0][0].where;
    expect(where).toMatchObject({
      viewerId: { in: ['v-1', 'v-2'] },
      directStreamId: 'ds-1',
      status: 'paid',
      seasonPass: false,
      directStreamEventId: { not: null },
      directStreamEvent: { scheduledStartAt: { gte: START, lte: END } },
    });
  });

  it('counts from any start when the season has none', async () => {
    await seasonCreditCents(db as never, { directStreamId: 'ds-1', email: 'p@example.com', startsAt: null, endsAt: END });
    const where = db.purchase.aggregate.mock.calls[0][0].where;
    expect(where.directStreamEvent).toEqual({ scheduledStartAt: { lte: END } });
  });

  it('is zero for an email that never bought', async () => {
    db.viewerIdentity.findMany.mockResolvedValue([]);
    await expect(
      seasonCreditCents(db as never, { directStreamId: 'ds-1', email: 'new@example.com', startsAt: START, endsAt: END }),
    ).resolves.toBe(0);
    expect(db.purchase.aggregate).not.toHaveBeenCalled();
  });
});

describe('findActiveSeasonPass', () => {
  it('finds an active, unexpired season pass for this email and team page', async () => {
    db.entitlement.findFirst.mockResolvedValue({ tokenId: 'tok-pass' });

    await expect(findActiveSeasonPass(db as never, 'ds-1', 'p@example.com', NOW)).resolves.toEqual({ tokenId: 'tok-pass' });
    const where = db.entitlement.findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({
      status: 'active',
      validTo: { gte: NOW },
      purchase: { viewerId: { in: ['v-1', 'v-2'] }, directStreamId: 'ds-1', seasonPass: true },
    });
  });

  it('finds nothing for an unknown email', async () => {
    db.viewerIdentity.findMany.mockResolvedValue([]);
    await expect(findActiveSeasonPass(db as never, 'ds-1', 'x@example.com', NOW)).resolves.toBeNull();
    expect(db.entitlement.findFirst).not.toHaveBeenCalled();
  });
});

describe('saveSeasonPass', () => {
  const current = { id: 'ds-1', seasonEndsAt: END };
  const valid = {
    enabled: true,
    priceInCents: 5000,
    startsAt: START.toISOString(),
    endsAt: END.toISOString(),
    label: '2026–27 Soccer',
  };

  it('saves the settings', async () => {
    await saveSeasonPass(db as never, current, valid, NOW);
    expect(db.directStream.update).toHaveBeenCalledWith({
      where: { id: 'ds-1' },
      data: {
        seasonPassEnabled: true,
        seasonPassPriceInCents: 5000,
        seasonStartsAt: START,
        seasonEndsAt: END,
        seasonLabel: '2026–27 Soccer',
      },
    });
    expect(db.entitlement.updateMany).not.toHaveBeenCalled();
  });

  it('needs a price of at least $1 and an end in the future to turn it on', async () => {
    await expect(saveSeasonPass(db as never, current, { ...valid, priceInCents: null }, NOW)).rejects.toBeInstanceOf(BadRequestError);
    await expect(saveSeasonPass(db as never, current, { ...valid, priceInCents: 50 }, NOW)).rejects.toBeInstanceOf(BadRequestError);
    await expect(saveSeasonPass(db as never, current, { ...valid, endsAt: null }, NOW)).rejects.toBeInstanceOf(BadRequestError);
    await expect(
      saveSeasonPass(db as never, current, { ...valid, endsAt: '2026-12-01T00:00:00.000Z' }, NOW),
    ).rejects.toBeInstanceOf(BadRequestError);
    await expect(
      saveSeasonPass(db as never, current, { ...valid, startsAt: '2027-04-01T00:00:00.000Z' }, NOW),
    ).rejects.toBeInstanceOf(BadRequestError);
    expect(db.directStream.update).not.toHaveBeenCalled();
  });

  it('can be turned off without a price or dates', async () => {
    await saveSeasonPass(db as never, current, { enabled: false }, NOW);
    expect(db.directStream.update).toHaveBeenCalledWith({
      where: { id: 'ds-1' },
      data: { seasonPassEnabled: false },
    });
  });

  it('moving the end later extends the passes already sold', async () => {
    const later = new Date('2027-04-01T06:00:00.000Z');
    db.entitlement.updateMany.mockResolvedValue({ count: 3 });

    const out = await saveSeasonPass(db as never, current, { ...valid, endsAt: later.toISOString() }, NOW);

    expect(db.entitlement.updateMany).toHaveBeenCalledWith({
      where: { status: 'active', purchase: { directStreamId: 'ds-1', seasonPass: true } },
      data: { validTo: seasonPassAccessUntil(later) },
    });
    expect(out.extendedPasses).toBe(3);
  });

  it('moving the end earlier leaves the passes already sold alone', async () => {
    await saveSeasonPass(db as never, current, { ...valid, endsAt: '2027-02-01T06:00:00.000Z' }, NOW);
    expect(db.entitlement.updateMany).not.toHaveBeenCalled();
  });
});

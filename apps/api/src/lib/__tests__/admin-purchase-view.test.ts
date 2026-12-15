import { describe, expect, it } from 'vitest';

import { formatAdminPurchase } from '../admin-purchase-view';

const base = {
  id: 'p-1',
  createdAt: new Date('2026-12-02T18:00:00Z'),
  paidAt: new Date('2026-12-02T18:02:00Z'),
  status: 'paid',
  amountCents: 100,
  processorFeeCents: 33,
  platformFeeCents: 10,
  ownerNetCents: 57,
  recipientType: 'personal',
  recipientOwnerAccountId: 'owner-1',
  recipientOrganizationId: null,
  viewer: { email: 'parent@example.com', phoneE164: null },
  game: null,
  channel: null,
  event: null,
  directStream: null,
};

describe('formatAdminPurchase', () => {
  it('shows a paid-game (DirectStream) purchase with its stream and the coach who gets paid', () => {
    const row = formatAdminPurchase({
      ...base,
      directStream: { id: 'ds-1', slug: 'tchs-varsity', title: 'TCHS Varsity', ownerAccount: { contactEmail: 'coach@example.com' } },
    });
    expect(row.directStream).toEqual({ id: 'ds-1', slug: 'tchs-varsity', title: 'TCHS Varsity' });
    expect(row.recipientIdentity).toBe('coach@example.com');
    expect(row.game).toBeNull();
    expect(row).toMatchObject({ id: 'p-1', status: 'paid', gross: 100, platformFee: 10, net: 57 });
  });

  it('keeps the game owner as the recipient for a game purchase', () => {
    const row = formatAdminPurchase({
      ...base,
      game: { id: 'g-1', title: 'Game', ownerAccount: { contactEmail: 'owner@example.com' } },
    });
    expect(row.game).toEqual({ id: 'g-1', title: 'Game' });
    expect(row.directStream).toBeNull();
    expect(row.recipientIdentity).toBe('owner@example.com');
  });

  it('names the game a one-game ticket was bought for', () => {
    const row = formatAdminPurchase({
      ...base,
      directStream: { id: 'ds-1', slug: 'tchs', title: 'TCHS Soccer', ownerAccount: { contactEmail: 'coach@example.com' } },
      directStreamEvent: { id: 'ev-1', eventSlug: '20261220-rival', title: 'TCHS vs Rival' },
    });
    expect(row.directStreamEvent).toEqual({ id: 'ev-1', eventSlug: '20261220-rival', title: 'TCHS vs Rival' });
    expect(row.directStream).toEqual({ id: 'ds-1', slug: 'tchs', title: 'TCHS Soccer' });
  });

  it('has no game for a team-wide ticket', () => {
    const row = formatAdminPurchase({
      ...base,
      directStream: { id: 'ds-1', slug: 'tchs', title: 'TCHS Soccer' },
    });
    expect(row.directStreamEvent).toBeNull();
  });

  it('marks a season pass', () => {
    const row = formatAdminPurchase({
      ...base,
      directStream: { id: 'ds-1', slug: 'tchs', title: 'TCHS Soccer' },
      seasonPass: true,
    });
    expect(row.seasonPass).toBe(true);
    expect(formatAdminPurchase(base).seasonPass).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { purchaseItemLabel } from '../admin-purchase-label';

describe('purchaseItemLabel', () => {
  it('names a paid-game (DirectStream) purchase, which has no game', () => {
    expect(purchaseItemLabel({ game: null, directStream: { id: 'ds', slug: 'tchs', title: 'TCHS Varsity' } })).toBe('TCHS Varsity');
  });

  it('names the game a one-game ticket was bought for', () => {
    expect(
      purchaseItemLabel({
        game: null,
        directStream: { id: 'ds', slug: 'tchs', title: 'TCHS Soccer' },
        directStreamEvent: { id: 'ev', eventSlug: '20261220-rival', title: 'TCHS vs Rival' },
      }),
    ).toBe('TCHS vs Rival');
  });

  it('names a season pass', () => {
    expect(
      purchaseItemLabel({ game: null, directStream: { id: 'ds', slug: 'tchs', title: 'TCHS Soccer' }, seasonPass: true }),
    ).toBe('TCHS Soccer · season pass');
  });

  it('prefers the game title', () => {
    expect(purchaseItemLabel({ game: { id: 'g', title: 'Game' } })).toBe('Game');
  });

  it('falls back to the channel, then the event path, then a dash', () => {
    expect(purchaseItemLabel({ game: null, channel: { id: 'c', teamSlug: 't', displayName: 'Team TV', orgShortName: 'o' } })).toBe('Team TV');
    expect(purchaseItemLabel({ game: null, event: { id: 'e', canonicalPath: '/o/t/e' } })).toBe('/o/t/e');
    expect(purchaseItemLabel({ game: null })).toBe('—');
  });
});

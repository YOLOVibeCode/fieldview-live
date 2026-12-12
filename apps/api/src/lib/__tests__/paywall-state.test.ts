/**
 * One answer to "is this page paywalled, and for how much?". A game decides for itself; where it
 * says nothing it follows the team page.
 */
import { describe, expect, it } from 'vitest';

import { resolvePaywall } from '../paywall-state';

const PAGE = { id: 'page-1', paywallEnabled: false, priceInCents: 0, paywallMessage: null as string | null };
const PAID_PAGE = { ...PAGE, paywallEnabled: true, priceInCents: 300, paywallMessage: 'Support the team' };
const game = (over: Record<string, unknown> = {}) => ({
  id: 'game-1',
  paywallEnabled: null as boolean | null,
  priceInCents: null as number | null,
  paywallMessage: null as string | null,
  ...over,
});

describe('resolvePaywall', () => {
  it('follows the team page when there is no game', () => {
    expect(resolvePaywall({ stream: PAID_PAGE })).toEqual({
      active: true,
      priceInCents: 300,
      message: 'Support the team',
      eventId: null,
      scope: 'team',
    });
  });

  it('follows the team page when the game says nothing', () => {
    expect(resolvePaywall({ stream: PAID_PAGE, event: game() })).toMatchObject({
      active: true,
      priceInCents: 300,
      message: 'Support the team',
      eventId: 'game-1',
      scope: 'game',
    });
  });

  it('lets a game be free on a paid team page', () => {
    expect(resolvePaywall({ stream: PAID_PAGE, event: game({ paywallEnabled: false }) }).active).toBe(false);
  });

  it('lets a game be paid on a free team page, at its own price and message', () => {
    expect(
      resolvePaywall({ stream: PAGE, event: game({ paywallEnabled: true, priceInCents: 500, paywallMessage: 'Senior night' }) }),
    ).toMatchObject({ active: true, priceInCents: 500, message: 'Senior night', scope: 'game' });
  });

  it("falls back to the team page's price when a paid game has none of its own", () => {
    expect(resolvePaywall({ stream: PAID_PAGE, event: game({ paywallEnabled: true }) }).priceInCents).toBe(300);
  });

  it('reports no price for a free game', () => {
    expect(resolvePaywall({ stream: PAID_PAGE, event: game({ paywallEnabled: false, priceInCents: 500 }) }).priceInCents).toBe(0);
  });
});

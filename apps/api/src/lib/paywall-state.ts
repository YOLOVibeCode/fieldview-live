/**
 * The one place that decides whether a page is paywalled and what it costs.
 *
 * A game (DirectStreamEvent) decides for itself; a field it leaves empty follows the team page.
 * Without a game this is the team page's own setting.
 */

interface PaywallFields {
  paywallEnabled: boolean | null;
  priceInCents: number | null;
  paywallMessage: string | null;
}

export interface ResolvedPaywall {
  /** True when a viewer must pay to watch. */
  active: boolean;
  /** 0 when not active. */
  priceInCents: number;
  message: string | null;
  /** The game a purchase here is for, or null for the team page. */
  eventId: string | null;
  /** What a purchase buys: this one game, or the whole team page. */
  scope: 'game' | 'team';
}

export function resolvePaywall(input: {
  stream: { id: string; paywallEnabled: boolean; priceInCents: number; paywallMessage: string | null };
  event?: ({ id: string } & PaywallFields) | null;
}): ResolvedPaywall {
  const { stream, event } = input;
  const active = event?.paywallEnabled ?? stream.paywallEnabled;
  return {
    active,
    priceInCents: active ? (event?.priceInCents ?? stream.priceInCents) : 0,
    message: event?.paywallMessage ?? stream.paywallMessage,
    eventId: event?.id ?? null,
    scope: event ? 'game' : 'team',
  };
}

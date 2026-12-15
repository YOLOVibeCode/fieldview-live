/** A team page's season pass as the API offers it: one purchase for every game until the season ends. */
export interface SeasonPassOffer {
  priceInCents: number;
  startsAt: string | null;
  endsAt: string;
  label: string | null;
}

/** "Mar 1" for the last day a pass covers. */
export function seasonEndLabel(endsAt: string): string {
  return new Date(endsAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

import { COACHES_PATH } from '../seo';

import { oneGameNight } from './one-game-night';
import { threeTeamsOneCamera } from './three-teams-one-camera';
import type { Walkthrough } from './types';

export * from './types';
export { frameAt } from './frame';

/** In the order a coach sees them on the Coaches page. */
export const WALKTHROUGHS: readonly Walkthrough[] = [oneGameNight, threeTeamsOneCamera];

export function findWalkthrough(slug: string): Walkthrough | undefined {
  return WALKTHROUGHS.find((walkthrough) => walkthrough.slug === slug);
}

export function walkthroughPath(walkthrough: Pick<Walkthrough, 'slug'>): string {
  return `${COACHES_PATH}/${walkthrough.slug}`;
}

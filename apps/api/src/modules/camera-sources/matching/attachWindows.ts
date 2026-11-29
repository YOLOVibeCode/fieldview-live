/** From 20 minutes before kickoff through 3 hours after. */

export const PRE_KICKOFF_MS = 20 * 60 * 1000;
export const FREQUENT_AFTER_MS = 30 * 60 * 1000;
export const ON_NOW_AFTER_MS = 3 * 60 * 60 * 1000;

export function attachWindow(now: Date): { gte: Date; lte: Date } {
  return {
    gte: new Date(now.getTime() - ON_NOW_AFTER_MS),
    lte: new Date(now.getTime() + PRE_KICKOFF_MS),
  };
}

/** Every minute: 20 minutes before kickoff through 30 minutes after. */
export function isFrequentAttach(startsAt: Date, now: Date): boolean {
  const t = startsAt.getTime();
  return t >= now.getTime() - FREQUENT_AFTER_MS && t <= now.getTime() + PRE_KICKOFF_MS;
}

/** After that, only on a five-minute wall-clock tick. */
export function isFiveMinuteTick(now: Date): boolean {
  return Math.floor(now.getTime() / 60_000) % 5 === 0;
}

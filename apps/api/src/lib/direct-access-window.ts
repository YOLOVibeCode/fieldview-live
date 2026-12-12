/**
 * How long a paid DirectStream purchase unlocks the stream.
 *
 * Interim rule until per-game / season access (docs/PAYWALL-PLAN.md §2.2, PR-D):
 * access lasts until GAME_ACCESS_HOURS after the next scheduled game starts
 * (a game already under way counts), and never less than MIN_ACCESS_HOURS from
 * purchase. A parent who buys days ahead, or whose game runs long, keeps access.
 *
 * When no upcoming game has a start time (the coach sold the team page without
 * scheduling the game), FieldView can't tell when the game is, so access lasts
 * UNSCHEDULED_ACCESS_HOURS: buying Friday evening still covers a Saturday night game.
 */

export const MIN_ACCESS_HOURS = 24;
export const GAME_ACCESS_HOURS = 6;
export const UNSCHEDULED_ACCESS_HOURS = 72;

const HOUR_MS = 60 * 60 * 1000;

export function directStreamAccessUntil(now: Date, gameStarts: Array<Date | null | undefined>): Date {
  const stillRelevant = gameStarts
    .filter((d): d is Date => d instanceof Date && !Number.isNaN(d.getTime()))
    .map((d) => d.getTime())
    .filter((start) => start + GAME_ACCESS_HOURS * HOUR_MS > now.getTime())
    .sort((a, b) => a - b);

  if (stillRelevant.length === 0) {
    return new Date(now.getTime() + UNSCHEDULED_ACCESS_HOURS * HOUR_MS);
  }
  const floor = now.getTime() + MIN_ACCESS_HOURS * HOUR_MS;
  const nextGameEnd = stillRelevant[0] + GAME_ACCESS_HOURS * HOUR_MS;
  return new Date(Math.max(floor, nextGameEnd));
}

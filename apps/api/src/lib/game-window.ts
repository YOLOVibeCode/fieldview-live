/**
 * One rule for "is this game on now", shared by the schedule and anything else that asks.
 *
 * A game is ON from 15 minutes before its start until its end time, or until 3 hours after the
 * start when it has no end time. It is LIVE when it is on and has a stream; on without a stream it
 * is "starting soon". After that it is past; before that, upcoming.
 */

import type { Prisma } from '@prisma/client';

export const ON_NOW_BEFORE_MS = 15 * 60 * 1000;
export const DEFAULT_GAME_LENGTH_MS = 3 * 60 * 60 * 1000;

export type GameState = 'upcoming' | 'starting_soon' | 'live' | 'past';
export type GameSection = 'live' | 'upcoming' | 'past';

interface Timed {
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
}

export function gameState(game: Timed, hasStream: boolean, now: Date): GameState {
  if (!game.scheduledStartAt) return 'upcoming';
  const start = game.scheduledStartAt.getTime();
  const end = game.scheduledEndAt ? game.scheduledEndAt.getTime() : start + DEFAULT_GAME_LENGTH_MS;
  const t = now.getTime();
  if (t < start - ON_NOW_BEFORE_MS) return 'upcoming';
  if (t >= end) return 'past';
  return hasStream ? 'live' : 'starting_soon';
}

/**
 * The database filter for each section. "live" means on now, with or without a stream; a game
 * that has no start time is only ever "upcoming".
 */
export function gameWhere(section: GameSection, now: Date): Prisma.DirectStreamEventWhereInput {
  const lead = new Date(now.getTime() + ON_NOW_BEFORE_MS);
  const defaultEndCutoff = new Date(now.getTime() - DEFAULT_GAME_LENGTH_MS);
  const started = { scheduledStartAt: { lte: lead } };
  const stillOn: Prisma.DirectStreamEventWhereInput = {
    OR: [
      { scheduledEndAt: { gt: now } },
      { scheduledEndAt: null, scheduledStartAt: { gt: defaultEndCutoff } },
    ],
  };
  const over: Prisma.DirectStreamEventWhereInput = {
    OR: [
      { scheduledEndAt: { lte: now } },
      { scheduledEndAt: null, scheduledStartAt: { lte: defaultEndCutoff } },
    ],
  };
  if (section === 'live') return { AND: [started, stillOn] };
  if (section === 'past') return { AND: [started, over] };
  return { OR: [{ scheduledStartAt: null }, { scheduledStartAt: { gt: lead } }] };
}

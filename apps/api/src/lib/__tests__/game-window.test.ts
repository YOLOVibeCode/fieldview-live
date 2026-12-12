/**
 * One rule for "is this game on now": from 15 minutes before the start until the end time, or
 * 3 hours after the start when there is no end. The schedule, and anything else that asks, uses it.
 */
import { describe, expect, it } from 'vitest';

import { gameState, gameWhere, ON_NOW_BEFORE_MS } from '../game-window';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = new Date('2026-12-18T01:00:00.000Z');
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);

describe('gameState', () => {
  it('is upcoming before the 15-minute lead', () => {
    expect(gameState({ scheduledStartAt: at(16 * MIN), scheduledEndAt: null }, true, NOW)).toBe('upcoming');
  });

  it('is on from 15 minutes before the start', () => {
    expect(ON_NOW_BEFORE_MS).toBe(15 * MIN);
    expect(gameState({ scheduledStartAt: at(15 * MIN), scheduledEndAt: null }, true, NOW)).toBe('live');
  });

  it('is live when on with a stream, starting soon when on without one', () => {
    const game = { scheduledStartAt: at(-10 * MIN), scheduledEndAt: null };
    expect(gameState(game, true, NOW)).toBe('live');
    expect(gameState(game, false, NOW)).toBe('starting_soon');
  });

  it('runs 3 hours from the start when there is no end', () => {
    expect(gameState({ scheduledStartAt: at(-179 * MIN), scheduledEndAt: null }, true, NOW)).toBe('live');
    expect(gameState({ scheduledStartAt: at(-180 * MIN), scheduledEndAt: null }, true, NOW)).toBe('past');
  });

  it('uses the end time when there is one, even past 3 hours or before it', () => {
    expect(gameState({ scheduledStartAt: at(-4 * HOUR), scheduledEndAt: at(MIN) }, true, NOW)).toBe('live');
    expect(gameState({ scheduledStartAt: at(-HOUR), scheduledEndAt: at(-MIN) }, true, NOW)).toBe('past');
  });

  it('treats a game with no start as upcoming', () => {
    expect(gameState({ scheduledStartAt: null, scheduledEndAt: null }, false, NOW)).toBe('upcoming');
  });
});

describe('gameWhere', () => {
  it('describes the same three groups the state does', () => {
    const live = gameWhere('live', NOW);
    const upcoming = gameWhere('upcoming', NOW);
    const past = gameWhere('past', NOW);
    expect(JSON.stringify(live)).toContain(at(15 * MIN).toISOString());
    expect(JSON.stringify(upcoming)).toContain(at(15 * MIN).toISOString());
    expect(JSON.stringify(past)).toContain(at(-3 * HOUR).toISOString());
  });
});

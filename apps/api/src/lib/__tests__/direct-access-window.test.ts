import { describe, expect, it } from 'vitest';

import { directStreamAccessUntil, GAME_ACCESS_HOURS, MIN_ACCESS_HOURS } from '../direct-access-window';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-05T15:00:00Z');
const at = (hoursFromNow: number) => new Date(now.getTime() + hoursFromNow * HOUR);

describe('directStreamAccessUntil', () => {
  it('gives 24 hours when no game is scheduled', () => {
    expect(directStreamAccessUntil(now, [])).toEqual(at(MIN_ACCESS_HOURS));
    expect(directStreamAccessUntil(now, [null, undefined])).toEqual(at(MIN_ACCESS_HOURS));
  });

  it('covers a game three days out that was bought early', () => {
    expect(directStreamAccessUntil(now, [at(72)])).toEqual(at(72 + GAME_ACCESS_HOURS));
  });

  it('keeps 24 hours when the game starts soon', () => {
    expect(directStreamAccessUntil(now, [at(1)])).toEqual(at(MIN_ACCESS_HOURS));
  });

  it('uses the next game, not a later one', () => {
    expect(directStreamAccessUntil(now, [at(200), at(48), at(100)])).toEqual(at(48 + GAME_ACCESS_HOURS));
  });

  it('buying during a game covers that game, not the next one', () => {
    expect(directStreamAccessUntil(now, [at(-2), at(48)])).toEqual(at(MIN_ACCESS_HOURS));
  });

  it('ignores games that ended long ago', () => {
    expect(directStreamAccessUntil(now, [at(-30), at(72)])).toEqual(at(72 + GAME_ACCESS_HOURS));
  });
});

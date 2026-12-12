import { describe, expect, it } from 'vitest';

import {
  directGameAccessUntil,
  directStreamAccessUntil,
  GAME_ACCESS_HOURS,
  MIN_ACCESS_HOURS,
  UNSCHEDULED_ACCESS_HOURS,
} from '../direct-access-window';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-05T15:00:00Z');
const at = (hoursFromNow: number) => new Date(now.getTime() + hoursFromNow * HOUR);

describe('directStreamAccessUntil', () => {
  // Bought Friday 6pm for a Saturday 7pm game the coach never put a time on:
  // 24 hours would lock the parent out at kickoff.
  it('gives three days when no game has a start time', () => {
    expect(UNSCHEDULED_ACCESS_HOURS).toBe(72);
    expect(directStreamAccessUntil(now, [])).toEqual(at(UNSCHEDULED_ACCESS_HOURS));
    expect(directStreamAccessUntil(now, [null, undefined])).toEqual(at(UNSCHEDULED_ACCESS_HOURS));
  });

  it('gives three days when every scheduled game is over', () => {
    expect(directStreamAccessUntil(now, [at(-30), at(-100)])).toEqual(at(UNSCHEDULED_ACCESS_HOURS));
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

describe('directGameAccessUntil', () => {
  it('lasts until two hours after the end time', () => {
    expect(directGameAccessUntil(now, { scheduledStartAt: at(48), scheduledEndAt: at(50) })).toEqual(at(52));
  });

  it('assumes four hours when there is no end time', () => {
    expect(directGameAccessUntil(now, { scheduledStartAt: at(48), scheduledEndAt: null })).toEqual(at(54));
  });

  it('covers a game that is already under way', () => {
    expect(directGameAccessUntil(now, { scheduledStartAt: at(-1), scheduledEndAt: null })).toEqual(
      new Date(now.getTime() + 24 * HOUR),
    );
  });

  it('gives at least a day from the purchase, even for a game that is over', () => {
    expect(directGameAccessUntil(now, { scheduledStartAt: at(-50), scheduledEndAt: at(-48) })).toEqual(at(24));
  });

  it('gives a day when the game has no time at all', () => {
    expect(directGameAccessUntil(now, { scheduledStartAt: null, scheduledEndAt: null })).toEqual(at(24));
  });
});


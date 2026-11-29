import { describe, expect, it } from 'vitest';

import {
  buildGameSlug,
  dateStampInZone,
  gameScoreboardNames,
  gameTitle,
  slugifyOpponent,
} from '../game-slug';

describe('slugifyOpponent', () => {
  it('turns FC Storm into fc-storm', () => {
    expect(slugifyOpponent('FC Storm')).toBe('fc-storm');
  });

  it('falls back to opponent when nothing alphanumeric remains', () => {
    expect(slugifyOpponent('***')).toBe('opponent');
  });
});

describe('dateStampInZone', () => {
  it('stamps the calendar day in America/Chicago', () => {
    // 16:00 UTC on 22 Nov is 10:00 in Chicago.
    const kickoff = new Date('2026-11-22T16:00:00.000Z');
    expect(dateStampInZone(kickoff, 'America/Chicago')).toBe('20261122');
  });

  it('uses the Chicago day when UTC has already rolled over', () => {
    // 05:00 UTC 22 Nov is 23:00 21 Nov in Chicago.
    const kickoff = new Date('2026-11-22T05:00:00.000Z');
    expect(dateStampInZone(kickoff, 'America/Chicago')).toBe('20261121');
  });
});

describe('buildGameSlug', () => {
  const kickoff = new Date('2026-11-22T16:00:00.000Z');

  it('builds YYYYMMDD-opponent', () => {
    expect(buildGameSlug(kickoff, 'FC Storm', [])).toBe('20261122-fc-storm');
  });

  it('appends -2 then -3 on a clash', () => {
    expect(
      buildGameSlug(kickoff, 'FC Storm', ['20261122-fc-storm'])
    ).toBe('20261122-fc-storm-2');
    expect(
      buildGameSlug(kickoff, 'FC Storm', ['20261122-fc-storm', '20261122-fc-storm-2'])
    ).toBe('20261122-fc-storm-3');
  });
});

describe('gameTitle and scoreboard names', () => {
  it('puts our team first when we are home', () => {
    expect(gameTitle('Sting', 'FC Storm', true)).toBe('Sting vs FC Storm');
    expect(gameScoreboardNames('Sting', 'FC Storm', true)).toEqual({
      scoreboardHomeTeam: 'Sting',
      scoreboardAwayTeam: 'FC Storm',
    });
  });

  it('puts the opponent first when we are away', () => {
    expect(gameTitle('Sting', 'FC Storm', false)).toBe('FC Storm vs Sting');
    expect(gameScoreboardNames('Sting', 'FC Storm', false)).toEqual({
      scoreboardHomeTeam: 'FC Storm',
      scoreboardAwayTeam: 'Sting',
    });
  });
});

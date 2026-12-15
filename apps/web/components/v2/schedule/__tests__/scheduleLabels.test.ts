/** How the schedule names days and splits a game's title into matchup and team. */

import { describe, expect, it } from 'vitest';

import { dayLabel, splitTitle } from '../TeamSchedule';

const NOW = new Date(2026, 11, 15, 15, 0); // Tue Dec 15 2026, 3 PM local

describe('dayLabel', () => {
  it('names today, tomorrow and yesterday', () => {
    expect(dayLabel(new Date(2026, 11, 15, 19, 30).toISOString(), NOW)).toBe('Today');
    expect(dayLabel(new Date(2026, 11, 16, 9, 0).toISOString(), NOW)).toBe('Tomorrow');
    expect(dayLabel(new Date(2026, 11, 14, 18, 0).toISOString(), NOW)).toBe('Yesterday');
  });

  it('gives weekday and date otherwise, with the year only when it differs', () => {
    expect(dayLabel(new Date(2026, 11, 18, 17, 45).toISOString(), NOW)).toMatch(/Fri.*Dec.*18/);
    expect(dayLabel(new Date(2026, 11, 18, 17, 45).toISOString(), NOW)).not.toMatch(/2026/);
    expect(dayLabel(new Date(2027, 1, 19, 16, 30).toISOString(), NOW)).toMatch(/2027/);
  });

  it('says when a date is not set', () => {
    expect(dayLabel(null, NOW)).toBe('Date to be announced');
  });
});

describe('splitTitle', () => {
  it('puts the matchup first and the team and sport under it', () => {
    expect(splitTitle('TCHS Soccer - JV2 vs Arlington Lamar')).toEqual({
      matchup: 'JV2 vs Arlington Lamar',
      context: 'TCHS Soccer',
    });
  });

  it('keeps a title with no team part whole', () => {
    expect(splitTitle('TCHS vs Rovers')).toEqual({ matchup: 'TCHS vs Rovers', context: null });
  });
});

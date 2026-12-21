import { describe, expect, it } from 'vitest';

import {
  buildLinkPreview,
  formatPreviewTime,
  matchup,
  previewImagePath,
  previewSlug,
  previewSourceFor,
  safeColor,
} from '../link-preview';

const GAME = {
  title: 'Central Soccer - Varsity vs Riverside',
  scoreboardHomeTeam: 'Central',
  scoreboardAwayTeam: 'Riverside',
  scoreboardHomeColor: '#FFFFFF',
  scoreboardAwayColor: '#1E40AF',
  scheduledStartAt: '2026-12-21T21:00:00.000Z',
  paywallEnabled: false,
  priceInCents: 0,
};

describe('formatPreviewTime', () => {
  it('shows the day and the time with its zone label', () => {
    expect(formatPreviewTime('2026-12-21T21:00:00.000Z')).toBe('Mon, Dec 21 at 3:00 PM CST');
  });

  it('labels summer time as daylight time', () => {
    expect(formatPreviewTime('2026-07-04T23:30:00.000Z')).toBe('Sat, Jul 4 at 6:30 PM CDT');
  });

  it.each([null, undefined, '', 'not a date'])('gives null for %s', (value) => {
    expect(formatPreviewTime(value)).toBeNull();
  });
});

describe('buildLinkPreview', () => {
  it('describes a free game: time, teams, and where to watch', () => {
    expect(buildLinkPreview(GAME)).toEqual({
      title: 'Central Soccer - Varsity vs Riverside',
      description: 'Mon, Dec 21 at 3:00 PM CST · Central vs Riverside · Free to watch live on FieldView.Live.',
      imageAlt: 'Central vs Riverside',
    });
  });

  it('names the price of a paid game', () => {
    expect(buildLinkPreview({ ...GAME, paywallEnabled: true, priceInCents: 500 }).description).toBe(
      'Mon, Dec 21 at 3:00 PM CST · Central vs Riverside · $5.00 to watch on FieldView.Live.'
    );
  });

  it('calls a game free when the paywall is on with no price', () => {
    expect(buildLinkPreview({ ...GAME, paywallEnabled: true, priceInCents: 0 }).description).toContain('Free');
  });

  it('describes a team page, which has no time or teams', () => {
    expect(buildLinkPreview({ title: 'Central Live Stream' })).toEqual({
      title: 'Central Live Stream',
      description: 'Free to watch live on FieldView.Live.',
      imageAlt: 'Central Live Stream',
    });
  });

  it('gives the plain preview when the page could not be read', () => {
    expect(buildLinkPreview(null)).toEqual({
      title: 'Live game on FieldView.Live',
      description: 'Watch live on FieldView.Live.',
      imageAlt: 'Live game on FieldView.Live',
    });
  });

  it('tidies whitespace in titles and team names', () => {
    const preview = buildLinkPreview({ ...GAME, title: '  Central\n Soccer ', scoreboardHomeTeam: ' Central  ' });
    expect(preview.title).toBe('Central Soccer');
    expect(preview.imageAlt).toBe('Central vs Riverside');
  });
});

describe('matchup', () => {
  it('needs both teams', () => {
    expect(matchup({ scoreboardHomeTeam: 'Central' })).toBeNull();
    expect(matchup({ scoreboardHomeTeam: 'Central', scoreboardAwayTeam: '  ' })).toBeNull();
  });
});

describe('safeColor', () => {
  it('keeps a six-digit hex color', () => {
    expect(safeColor('#c4b5fd', '#000000')).toBe('#c4b5fd');
  });

  it.each([null, undefined, 'red', '#fff', 'url(x)', '#12345g'])('falls back for %s', (value) => {
    expect(safeColor(value, '#000000')).toBe('#000000');
  });
});

describe('previewSlug', () => {
  it('accepts a team page and a game page, lower-cased', () => {
    expect(previewSlug('Central')).toBe('central');
    expect(previewSlug('central/soccer-20261221-varsity')).toBe('central/soccer-20261221-varsity');
  });

  it.each([null, '', 'a/b/c', '../x', 'central/', 'cen tral', 'a?b=1'])('refuses %s', (value) => {
    expect(previewSlug(value)).toBeNull();
  });
});

describe('previewImagePath', () => {
  it('encodes the slug into the query', () => {
    expect(previewImagePath('central/soccer-1')).toBe('/api/og/game?slug=central%2Fsoccer-1');
  });
});

describe('previewSourceFor', () => {
  it('keeps everything for a game page', () => {
    expect(previewSourceFor('central/soccer-1', GAME)).toBe(GAME);
  });

  it('keeps only the title and price for a team page', () => {
    expect(previewSourceFor('central', GAME)).toEqual({ title: GAME.title, paywallEnabled: false, priceInCents: 0 });
  });

  it('passes a missing page through', () => {
    expect(previewSourceFor('central', null)).toBeNull();
  });
});

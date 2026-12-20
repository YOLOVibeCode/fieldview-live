import { describe, expect, it } from 'vitest';

import { scorekeepingAccess } from '../scorekeeping-access';

/** The switches of the one real team in production on 2026-12-16 (TCHS). */
const TCHS = { allowViewerScoreEdit: true, allowAnonymousScoreEdit: true, allowViewerReporting: false };
/** Crowd scoring on, but only for fans who said who they are. */
const NAMED_FANS_ONLY = { allowViewerScoreEdit: true, allowAnonymousScoreEdit: false, allowViewerReporting: false };

const fan = { isCoach: false, signedIn: false };
const signedInFan = { isCoach: false, signedIn: true };
const coach = { isCoach: true, signedIn: false };

describe('scorekeepingAccess', () => {
  describe('a signed-out fan where anyone may change the score (TCHS)', () => {
    const access = scorekeepingAccess({ ...fan, ...TCHS });

    it('may tap the board', () => expect(access.editable).toBe(true));
    it('changes the score without being asked for a name', () => expect(access.scoreNeedsName).toBe(false));
    // The server takes the clock and the half only from someone signed in, so the page asks
    // first instead of showing "Enter your name to take part." with no field.
    it('is asked for a name before the clock or the half', () => expect(access.clockNeedsName).toBe(true));
  });

  describe('a signed-out fan where the coach wants named fans', () => {
    const access = scorekeepingAccess({ ...fan, ...NAMED_FANS_ONLY });

    it('may tap the board', () => expect(access.editable).toBe(true));
    it('is asked for a name before the score', () => expect(access.scoreNeedsName).toBe(true));
    it('is asked for a name before the clock or the half', () => expect(access.clockNeedsName).toBe(true));
  });

  it.each([
    ['TCHS switches', TCHS],
    ['named fans only', NAMED_FANS_ONLY],
  ])('asks a signed-in fan for nothing (%s)', (_label, switches) => {
    expect(scorekeepingAccess({ ...signedInFan, ...switches })).toEqual({
      editable: true,
      scoreNeedsName: false,
      clockNeedsName: false,
    });
  });

  it('asks the coach for nothing, whatever the switches', () => {
    const allOff = { allowViewerScoreEdit: false, allowAnonymousScoreEdit: false, allowViewerReporting: false };
    for (const switches of [TCHS, NAMED_FANS_ONLY, allOff, { ...TCHS, allowViewerReporting: true }]) {
      expect(scorekeepingAccess({ ...coach, ...switches })).toEqual({
        editable: true,
        scoreNeedsName: false,
        clockNeedsName: false,
      });
    }
  });

  it('offers a signed-out fan nothing when the coach has not turned crowd scoring on', () => {
    expect(
      scorekeepingAccess({ ...fan, allowViewerScoreEdit: false, allowAnonymousScoreEdit: true, allowViewerReporting: false }),
    ).toEqual({ editable: false, scoreNeedsName: false, clockNeedsName: false });
  });

  it('leaves the board to crowd reports when the coach uses those instead', () => {
    for (const who of [fan, signedInFan]) {
      expect(scorekeepingAccess({ ...who, ...TCHS, allowViewerReporting: true })).toEqual({
        editable: false,
        scoreNeedsName: false,
        clockNeedsName: false,
      });
    }
  });

  it('treats switches the page has not loaded yet as off', () => {
    expect(scorekeepingAccess({ ...fan })).toEqual({ editable: false, scoreNeedsName: false, clockNeedsName: false });
  });
});

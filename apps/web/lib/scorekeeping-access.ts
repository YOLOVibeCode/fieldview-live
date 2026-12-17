/**
 * What a viewer may do on the scoreboard, and what the page must ask first.
 *
 * It mirrors the server's gate (apps/api/src/lib/stream-participant.ts): the coach may do
 * anything; a fan needs the coach's crowd-scoring switch and a sign-in; and without a
 * sign-in a fan may change the score only where the coach lets anyone do that. The clock
 * and the half are never open to someone with no name.
 */

export interface ScorekeepingInput {
  /** The stream admin (coach) is signed in on this page. */
  isCoach: boolean;
  /** The viewer has a sign-in (registered, or joined with just a name). */
  signedIn: boolean;
  /** "Let fans keep score". */
  allowViewerScoreEdit?: boolean | null;
  /** "Anyone can edit scores without registering". */
  allowAnonymousScoreEdit?: boolean | null;
  /** Crowd reports: the board is then fed by reports, not edited directly. */
  allowViewerReporting?: boolean | null;
}

export interface ScorekeepingAccess {
  /** The board takes taps (score, clock, half). */
  editable: boolean;
  /** A tap on the score asks for a name before anything else. */
  scoreNeedsName: boolean;
  /** A tap on the clock or the half asks for a name before anything else. */
  clockNeedsName: boolean;
}

export function scorekeepingAccess(input: ScorekeepingInput): ScorekeepingAccess {
  if (input.isCoach) return { editable: true, scoreNeedsName: false, clockNeedsName: false };

  const direct = !input.allowViewerReporting;
  // The coach lets fans keep score, but this one has not said who they are: the board
  // still takes the tap, and the tap asks for a name instead of leaving them no way in.
  const namelessFan = direct && !input.signedIn && !!input.allowViewerScoreEdit;

  return {
    editable: namelessFan || (direct && input.signedIn),
    scoreNeedsName: namelessFan && !input.allowAnonymousScoreEdit,
    clockNeedsName: namelessFan,
  };
}

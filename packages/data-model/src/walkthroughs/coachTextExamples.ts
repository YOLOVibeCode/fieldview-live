/**
 * Practice game days for the public Coaches pages.
 *
 * Each one is a made-up team, a made-up broadcast, and the texts a coach sends
 * with the exact replies FieldView texts back. The Coaches demos show these
 * words, and an API test sends the same texts through the real text engine and
 * compares, so a demo cannot drift from the product. Change a reply template
 * and that test fails until the words here match.
 *
 * Made-up names only: this repository and the pages are public.
 */

export interface PracticeGame {
  /** The last part of the page's address. */
  slug: string;
  title: string;
  /** ISO time. */
  startsAt: string;
}

export interface PracticeBroadcast {
  /** The title typed into the camera's app. */
  title: string;
  /** ISO time. */
  startedAt: string;
}

/** What FieldView does by itself, with no text. */
export interface PracticeAutoFill {
  /** ISO time the camera is checked. */
  at: string;
  broadcast: PracticeBroadcast;
  /** The game page that fills in by itself, or null when FieldView will not guess. */
  fills: string | null;
}

export interface PracticeText {
  /** ISO time the text is sent. */
  at: string;
  text: string;
  reply: string;
  /** Slugs of the pages that show the broadcast once the reply is in. */
  showing: readonly string[];
}

export interface PracticeGameDay {
  teamSlug: string;
  timeZone: string;
  games: readonly PracticeGame[];
  autoFills: readonly PracticeAutoFill[];
  /** What is live while the texts are sent. */
  broadcast: PracticeBroadcast;
  /** Slugs of the pages that already show the broadcast before the first text. */
  showingAtStart: readonly string[];
  texts: readonly PracticeText[];
}

const TIME_ZONE = 'America/Chicago';

const NAMED_FRIDAY: PracticeBroadcast = { title: 'Tigers vs Riverside', startedAt: '2027-02-06T00:40:00.000Z' };
const UNNAMED_FRIDAY: PracticeBroadcast = { title: 'Friday recording', startedAt: '2027-02-06T00:52:00.000Z' };

/** One game at 7:00 PM. A named broadcast fills the page; an unnamed one needs a text. */
export const ONE_GAME_NIGHT = {
  teamSlug: 'tigers',
  timeZone: TIME_ZONE,
  games: [{ slug: 'varsity', title: 'Varsity vs Riverside', startsAt: '2027-02-06T01:00:00.000Z' }],
  autoFills: [
    { at: '2027-02-06T00:41:00.000Z', broadcast: NAMED_FRIDAY, fills: 'varsity' },
    { at: '2027-02-06T00:55:00.000Z', broadcast: UNNAMED_FRIDAY, fills: null },
  ],
  broadcast: UNNAMED_FRIDAY,
  showingAtStart: [],
  texts: [
    {
      at: '2027-02-06T00:55:00.000Z',
      text: 'LIVE',
      reply:
        'FieldView.Live: Live now: Friday recording (Veo, started 6:52 PM). Varsity vs Riverside has no stream yet. Text ATTACH to put it on your game.',
      showing: [],
    },
    {
      at: '2027-02-06T00:56:00.000Z',
      text: 'put the Veo stream on the game',
      reply:
        'FieldView.Live: Done. Varsity vs Riverside now shows Friday recording from Veo, started 6:52 PM. https://fieldview.live/direct/tigers/varsity Viewers may need to refresh. Text UNDO to put it back.',
      showing: ['varsity'],
    },
  ],
} as const satisfies PracticeGameDay;

const MATCH_DAY: PracticeBroadcast = { title: 'Tigers vs Riverside', startedAt: '2027-02-05T21:55:00.000Z' };

/** JV2 at 4:00, JV at 5:30 and varsity at 7:00, all filmed by one camera in one broadcast. */
export const THREE_TEAMS_ONE_CAMERA = {
  teamSlug: 'tigers',
  timeZone: TIME_ZONE,
  games: [
    { slug: 'jv2', title: 'JV2 vs Riverside', startsAt: '2027-02-05T22:00:00.000Z' },
    { slug: 'jv', title: 'JV vs Riverside', startsAt: '2027-02-05T23:30:00.000Z' },
    { slug: 'varsity', title: 'Varsity vs Riverside', startsAt: '2027-02-06T01:00:00.000Z' },
  ],
  autoFills: [
    { at: '2027-02-05T21:56:00.000Z', broadcast: MATCH_DAY, fills: 'jv2' },
    { at: '2027-02-05T23:32:00.000Z', broadcast: MATCH_DAY, fills: null },
  ],
  broadcast: MATCH_DAY,
  showingAtStart: ['jv2'],
  texts: [
    {
      at: '2027-02-05T23:32:00.000Z',
      text: 'GAMES',
      reply:
        'FieldView.Live: Your games: JV2 vs Riverside, Fri 4:00 PM, on now, has a stream; JV vs Riverside, Fri 5:30 PM, on now, no stream; Varsity vs Riverside, Fri 7:00 PM, no stream.',
      showing: ['jv2'],
    },
    {
      at: '2027-02-05T23:33:00.000Z',
      text: 'put the stream on the game',
      reply:
        'FieldView.Live: 2 games are on now. Which one gets Tigers vs Riverside? Reply with a number:\n1 JV2 vs Riverside, 4:00 PM\n2 JV vs Riverside, 5:30 PM\n0 None of these',
      showing: ['jv2'],
    },
    {
      at: '2027-02-05T23:33:00.000Z',
      text: '2',
      reply:
        'FieldView.Live: Done. JV vs Riverside now shows Tigers vs Riverside from Veo, started 3:55 PM. https://fieldview.live/direct/tigers/jv Viewers may need to refresh. Text UNDO to put it back.',
      showing: ['jv2', 'jv'],
    },
    {
      at: '2027-02-06T00:05:00.000Z',
      text: 'put the stream on all the games',
      reply:
        'FieldView.Live: Done. Varsity vs Riverside, JV2 vs Riverside and JV vs Riverside now show Tigers vs Riverside from Veo, started 3:55 PM. Viewers may need to refresh. Text UNDO to put them all back.',
      showing: ['jv2', 'jv', 'varsity'],
    },
    {
      at: '2027-02-06T00:06:00.000Z',
      text: 'UNDO',
      reply:
        'FieldView.Live: Put back. Varsity vs Riverside shows its earlier stream again.',
      showing: ['jv2', 'jv'],
    },
    {
      at: '2027-02-06T00:50:00.000Z',
      text: 'put the stream on the varsity game',
      reply:
        'FieldView.Live: Done. Varsity vs Riverside now shows Tigers vs Riverside from Veo, started 3:55 PM. https://fieldview.live/direct/tigers/varsity Viewers may need to refresh. Text UNDO to put it back.',
      showing: ['jv2', 'jv', 'varsity'],
    },
  ],
} as const satisfies PracticeGameDay;

/** Every practice game day, for the test that runs them through the real engine. */
export const PRACTICE_GAME_DAYS: Readonly<Record<string, PracticeGameDay>> = {
  'one-game-night': ONE_GAME_NIGHT,
  'three-teams-one-camera': THREE_TEAMS_ONE_CAMERA,
};

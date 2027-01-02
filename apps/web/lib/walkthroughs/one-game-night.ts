import { ONE_GAME_NIGHT } from '@fieldview/data-model';

import type { Walkthrough } from './types';

const [named, unnamed] = ONE_GAME_NIGHT.autoFills;
const [askLive, putOnGame] = ONE_GAME_NIGHT.texts;

export const oneGameNight: Walkthrough = {
  slug: 'one-game-night',
  choice: 'I have one game tonight',
  title: 'Go live on a one-game night',
  description:
    'Practice a game night: start the camera, watch the game page fill in by itself, and fix it with one text when it does not.',
  moment: 'It is 6:40 on Friday. Kickoff is at 7:00, and parents already have the link.',
  minutes: 3,
  games: ONE_GAME_NIGHT.games,
  timeZone: ONE_GAME_NIGHT.timeZone,
  steps: [
    {
      clock: '6:40 PM',
      title: 'Start the camera',
      body: 'The parents’ page is empty. Start the broadcast in your camera’s app, with the opponent’s name in the title.',
      action: { kind: 'broadcast', title: named.broadcast.title, fills: named.fills ? [named.fills] : [] },
    },
    {
      clock: '6:41 PM',
      title: 'The page filled in by itself',
      body: 'From 20 minutes before kickoff, FieldView checks Veo every minute. One game is on, one broadcast is live, and both titles say Riverside, so it put them together.',
      action: { kind: 'continue', label: 'Now try it with a poor title' },
    },
    {
      clock: '6:52 PM',
      title: 'Next Friday, someone else starts the camera',
      body: 'They are in a hurry and leave the title as it is.',
      action: { kind: 'broadcast', title: unnamed.broadcast.title, fills: unnamed.fills ? [unnamed.fills] : [] },
      scene: { showing: [] },
    },
    {
      clock: '6:55 PM',
      title: 'Five minutes to go, and the page is still empty',
      body: 'The title does not name either team, so FieldView will not guess. Text LIVE to see what it can find.',
      action: { kind: 'text', turn: askLive },
    },
    {
      clock: '6:56 PM',
      title: 'It found the broadcast. Put it on the game',
      body: 'Use your own words. It needs to hear something like “put” or “add”, and “stream” or “Veo”.',
      action: { kind: 'text', turn: putOnGame },
    },
    {
      clock: '6:56 PM',
      title: 'Check it the way a parent sees it',
      body: 'The game is on the page. Every video starts silent, so tap once for sound.',
      action: { kind: 'sound', page: 'varsity' },
    },
  ],
  finish: {
    title: 'The game is on, with four minutes to spare',
    body: 'A parent who had the page open early may need to refresh it once.',
  },
  written: [
    'Put the opponent’s name in the title when you start the broadcast in Veo.',
    'Open the game page on your phone. From 20 minutes before kickoff, it fills in by itself within a minute or so.',
    'Still empty? Text “put the Veo stream on the game”.',
    'Tap for sound and check the picture.',
  ],
  doIt: {
    href: '/owners/direct-streams',
    label: 'Open my games',
    note: 'Check that your next game has the right opponent, date and time. The page fills in by itself only when they are right and Veo is connected.',
  },
};

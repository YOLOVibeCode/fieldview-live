import { THREE_TEAMS_ONE_CAMERA } from '@fieldview/data-model';

import type { Walkthrough } from './types';

const [askGames, unnamedGame, pickTwo, allGames, undo, varsityGame] = THREE_TEAMS_ONE_CAMERA.texts;

export const threeTeamsOneCamera: Walkthrough = {
  slug: 'three-teams-one-camera',
  choice: 'Several teams share one camera',
  title: 'Run a match day with three teams and one camera',
  description:
    'Practice a match day with JV2, JV and varsity on one camera: text the stream to the right page, and take it back when it goes to the wrong one.',
  moment: 'It is 5:32 on match day. JV2 started at 4:00, JV has just kicked off, and varsity plays at 7:00.',
  minutes: 3,
  games: THREE_TEAMS_ONE_CAMERA.games,
  timeZone: THREE_TEAMS_ONE_CAMERA.timeZone,
  steps: [
    {
      clock: '5:32 PM',
      title: 'JV has kicked off and its page is empty',
      body: 'JV2’s page filled in by itself at 4:00. Now two games are on, and FieldView will not guess between them. Text GAMES to see your pages.',
      action: { kind: 'text', turn: askGames },
      scene: { showing: THREE_TEAMS_ONE_CAMERA.showingAtStart },
    },
    {
      clock: '5:33 PM',
      title: 'JV is on now, with no stream',
      body: 'Ask for the stream without saying which game, and see what happens.',
      action: { kind: 'text', turn: unnamedGame },
    },
    {
      clock: '5:33 PM',
      title: 'It asks instead of guessing',
      body: 'JV is number 2. Text back the number.',
      action: { kind: 'text', turn: pickTwo },
    },
    {
      clock: '6:05 PM',
      title: 'Someone gets ahead of themselves',
      body: 'JV is still playing, and varsity is an hour away. A helper sends the stream to every game.',
      action: { kind: 'text', turn: allGames },
    },
    {
      clock: '6:06 PM',
      title: 'Varsity parents are now watching JV',
      body: 'Take it back. UNDO works for 30 minutes and changes only what that last text changed.',
      action: { kind: 'text', turn: undo },
    },
    {
      clock: '6:50 PM',
      title: 'Varsity is next, and the camera is still running',
      body: 'This time name the game, so there is no question to answer.',
      action: { kind: 'text', turn: varsityGame },
    },
  ],
  finish: {
    title: 'Three games, three pages, and nobody opened a laptop',
    body: 'If the camera starts a new broadcast for the next game, text again. A page keeps the stream a person gave it until a person changes it.',
  },
  written: [
    'Add every game before match day. Each one has its own link, and texting cannot create a page.',
    'When a game starts, text “put the stream on the JV game”. Name two with “the JV and JV2 games”, or say “all the games”.',
    'Went to the wrong page? Text UNDO within 30 minutes.',
    'New broadcast for the next game? Text again and name the game.',
  ],
  doIt: {
    href: '/owners/text-commands',
    label: 'Set up text commands',
    note: 'Add your phone, and one for each helper.',
  },
};

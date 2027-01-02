/** "Something went wrong": what the coach sees, why, and the quickest fix. */
export interface RescueRow {
  id: string;
  see: string;
  why: string;
  fix: string;
}

export const RESCUE_ROWS: readonly RescueRow[] = [
  {
    id: 'no-game',
    see: 'The page says “No game right now”',
    why: 'Nothing is on the page yet.',
    fix: 'Text “put the stream on the game”, or open the page’s Admin Panel and press Find live stream.',
  },
  {
    id: 'last-game',
    see: 'The page plays the last game',
    why: 'This game has no stream of its own yet, so it shows the team page’s last one.',
    fix: 'Start the new broadcast, then do the same as above.',
  },
  {
    id: 'wrong-game',
    see: 'The stream is on the wrong game',
    why: 'The text named a different game, or all of them.',
    fix: 'Text UNDO within 30 minutes. Each page goes back to what it showed before.',
  },
  {
    id: 'old-picture',
    see: 'One parent sees an old picture',
    why: 'They had the page open before the stream changed.',
    fix: 'Ask them to refresh the page.',
  },
  {
    id: 'nothing-live',
    see: '“Nothing is live on Veo right now”',
    why: 'The camera may be recording without broadcasting.',
    fix: 'Start the live broadcast in Veo, wait a minute, and try again.',
  },
  {
    id: 'reconnect',
    see: '“Veo needs to be reconnected”',
    why: 'Veo signed FieldView out.',
    fix: 'Open Streaming providers in your account and sign in to Veo again.',
  },
  {
    id: 'late',
    see: 'Kickoff is late',
    why: 'Parents are looking at an empty page and texting you.',
    // A Broadcast Message goes out over the chat connection, which needs a signed-in viewer.
    fix: 'In the page’s Admin Panel, put the new time in the Welcome Message. Everyone who opens the page sees it. A Broadcast Message reaches people already in the chat.',
  },
];

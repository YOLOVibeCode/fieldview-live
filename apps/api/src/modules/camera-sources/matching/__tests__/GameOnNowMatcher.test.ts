/**
 * Last weekend Fuse scored these Veo titles 0.10–0.16 against a 0.7 bar and attached nothing.
 * One game on now + one fresh stream + a shared team word attaches.
 */

import { describe, expect, it } from 'vitest';

import type { LiveStream, MatchCandidate } from '../../interfaces';
import { GameOnNowMatcher } from '../GameOnNowMatcher';

const NOW = new Date('2026-11-22T17:00:00.000Z');

const GAME: MatchCandidate = {
  eventId: 'ev-1',
  eventSlug: '20261122-fc-storm',
  title: 'Sting WTX Quinn 2009 vs FC Storm',
  directStreamSlug: 'stingquinn',
  currentStreamUrl: null,
};

const VEO: LiveStream = {
  provider: 'veo',
  title: 'Sting Soccer Club WTX N1 B2009/10 Quinn vs FC Storm',
  streamUrl: 'https://stream.mux.com/sting-storm.m3u8',
  startedAt: new Date('2026-11-22T16:50:00.000Z'),
};

describe('GameOnNowMatcher', () => {
  const matcher = new GameOnNowMatcher(() => NOW);

  it('attaches last weekend’s Veo title to the one game on now', async () => {
    const matches = await matcher.match([VEO], [GAME]);

    expect(matches).toEqual([{ stream: VEO, event: GAME, confidence: 1 }]);
  });

  it('leaves the game alone when the live camera is another team', async () => {
    const other: LiveStream = {
      ...VEO,
      title: 'Diablos 2010 vs Alliance SC',
      streamUrl: 'https://stream.mux.com/other.m3u8',
    };

    expect(await matcher.match([other], [GAME])).toEqual([]);
  });

  it('does not pick when two games are on now', async () => {
    const otherGame: MatchCandidate = {
      ...GAME,
      eventId: 'ev-2',
      eventSlug: '20261122-celtic',
      title: 'Sting WTX Quinn 2009 vs NTX Celtic',
    };

    expect(await matcher.match([VEO], [GAME, otherGame])).toEqual([]);
  });
});

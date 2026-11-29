/**
 * Attach by the game-on-now rule, not by title score. Fuse failed last weekend
 * at 0.10–0.16. A shared team/opponent word is required for the unattended job.
 */

import type { CoachGame } from '../../coach-text/interfaces';
import { planAttach } from '../../coach-text/resolve/GameResolver';
import type { IStreamMatcher, LiveStream, MatchCandidate, StreamMatch } from '../interfaces';
import { sharesTitleWord } from './sharedTitleWords';

function asGame(candidate: MatchCandidate): CoachGame {
  return {
    eventId: candidate.eventId,
    directStreamId: '',
    title: candidate.title,
    parentSlug: candidate.directStreamSlug,
    eventSlug: candidate.eventSlug,
    scheduledStartAt: null,
    streamUrl: candidate.currentStreamUrl,
  };
}

export class GameOnNowMatcher implements IStreamMatcher {
  constructor(private readonly now: () => Date = () => new Date()) {}

  async match(streams: LiveStream[], candidates: MatchCandidate[]): Promise<StreamMatch[]> {
    const plan = planAttach({
      games: candidates.map(asGame),
      streams,
      now: this.now(),
    });
    if (plan.kind !== 'attach') return [];
    if (!sharesTitleWord(plan.game.title, plan.stream.title)) return [];
    const event = candidates.find((candidate) => candidate.eventId === plan.game.eventId);
    if (!event) return [];
    return [{ stream: plan.stream, event, confidence: 1 }];
  }
}

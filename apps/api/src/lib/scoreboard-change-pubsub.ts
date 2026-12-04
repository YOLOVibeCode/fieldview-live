/**
 * Live scoreboard history: each new change row goes to everyone watching the board,
 * keyed by scope (parent slug or parent/event), same as the scoreboard SSE.
 */

import type { ScoreboardChangeRecord } from '../services/scoreboard-change.interfaces';
import { logger } from './logger';

type Handler = (change: ScoreboardChangeRecord) => void;

export class ScoreboardChangePubSub {
  private handlers = new Map<string, Set<Handler>>();

  publish(scopeKey: string, change: ScoreboardChangeRecord): void {
    this.handlers.get(scopeKey)?.forEach((handler) => {
      try {
        handler(change);
      } catch (error) {
        logger.error({ error, scopeKey }, 'Error in scoreboard change subscriber');
      }
    });
  }

  subscribe(scopeKey: string, handler: Handler): () => void {
    const set = this.handlers.get(scopeKey) ?? new Set<Handler>();
    set.add(handler);
    this.handlers.set(scopeKey, set);
    return () => {
      set.delete(handler);
      if (set.size === 0) this.handlers.delete(scopeKey);
    };
  }
}

let instance: ScoreboardChangePubSub | null = null;

export function getScoreboardChangePubSub(): ScoreboardChangePubSub {
  instance ??= new ScoreboardChangePubSub();
  return instance;
}

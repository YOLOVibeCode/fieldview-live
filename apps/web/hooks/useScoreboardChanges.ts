'use client';

import { useCallback, useEffect, useState } from 'react';

import { onScoreboardChange } from '@/lib/api/scoreboard/scoreboardApi';
import {
  scoreboardChangeClient,
  type ScoreboardChangeRecord,
} from '@/lib/api/scoreboard/scoreboardChangeApi';

const MAX_ROWS = 50;

/**
 * The board's change history: loaded once, then new rows arrive live over the
 * scoreboard SSE (opened by useScoreboardData), so every viewer sees who changed what.
 */
export function useScoreboardChanges(slug: string | null): {
  changes: ScoreboardChangeRecord[];
  refresh: () => Promise<void>;
} {
  const [changes, setChanges] = useState<ScoreboardChangeRecord[]>([]);

  const refresh = useCallback(async () => {
    if (!slug) {
      setChanges([]);
      return;
    }
    try {
      setChanges(await scoreboardChangeClient.listRecent(slug));
    } catch {
      setChanges([]);
    }
  }, [slug]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!slug) return;
    return onScoreboardChange(slug, (change) => {
      setChanges((prev) =>
        prev.some((c) => c.id === change.id) ? prev : [change, ...prev].slice(0, MAX_ROWS),
      );
    });
  }, [slug]);

  return { changes, refresh };
}

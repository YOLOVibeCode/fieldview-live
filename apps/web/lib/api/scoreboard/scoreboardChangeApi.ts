/**
 * History of score and clock commits. Separate from the score writer.
 */

import { apiRequest } from '@/lib/api-client';

export type ScoreboardChangeField =
  | 'homeScore'
  | 'awayScore'
  | 'homeTeamName'
  | 'awayTeamName'
  | 'period'
  | 'clock'
  | 'clock_start'
  | 'clock_pause'
  | 'clock_reset';

export interface ScoreboardChangeRecord {
  id: string;
  field: ScoreboardChangeField;
  fromValue: string;
  toValue: string;
  matchClockLabel: string;
  periodLabel: string;
  /** Who made it: "Coach", "Acel P.", "Guest". */
  editedBy: string;
  createdAt: string;
}

export interface IScoreboardChangeReader {
  listRecent(slug: string): Promise<ScoreboardChangeRecord[]>;
}

export class ScoreboardChangeClient implements IScoreboardChangeReader {
  async listRecent(slug: string): Promise<ScoreboardChangeRecord[]> {
    return apiRequest<ScoreboardChangeRecord[]>(
      `/api/direct/${encodeURIComponent(slug)}/scoreboard/changes`
    );
  }
}

export const scoreboardChangeClient = new ScoreboardChangeClient();

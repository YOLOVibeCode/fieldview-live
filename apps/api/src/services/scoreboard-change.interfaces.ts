/** What a history row records. `clock` is a clock set to a time; the others name the action. */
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

/** One committed scoreboard change. */
export interface ScoreboardChangeRecord {
  id: string;
  field: ScoreboardChangeField;
  fromValue: string;
  toValue: string;
  matchClockLabel: string;
  periodLabel: string;
  /** Display name: "Coach", "Acel P.", "Guest". */
  editedBy: string;
  createdAt: string;
}

export interface AppendScoreboardChange {
  scoreboardId: string;
  field: ScoreboardChangeField;
  fromValue: string;
  toValue: string;
  matchClockLabel: string;
  periodLabel: string;
  editedBy: string;
  viewerIdentityId?: string | null;
}

/** Writes one history row. Skips a no-op (returns null). */
export interface IScoreboardChangeWriter {
  append(change: AppendScoreboardChange): Promise<ScoreboardChangeRecord | null>;
}

/** Reads history newest first. */
export interface IScoreboardChangeReader {
  listRecent(scoreboardId: string, limit?: number): Promise<ScoreboardChangeRecord[]>;
}

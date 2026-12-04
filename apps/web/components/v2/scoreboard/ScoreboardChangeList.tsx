/**
 * Per-game change log. Newest half first. Goals above clock corrections.
 */

import type { ScoreboardChangeRecord } from '@/lib/api/scoreboard/scoreboardChangeApi';
import { arrangeScoreHistory } from '@/lib/scoreboard/arrangeScoreHistory';

export interface ScoreboardChangeListProps {
  changes: ScoreboardChangeRecord[];
  homeName: string;
  awayName: string;
}

function abbrev(name: string): string {
  return name.slice(0, 3).toUpperCase();
}

function when(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** What changed, in sideline words. */
function what(change: ScoreboardChangeRecord, homeName: string, awayName: string): string {
  switch (change.field) {
    case 'homeScore':
      return `${abbrev(homeName)} ${change.fromValue} → ${change.toValue}`;
    case 'awayScore':
      return `${abbrev(awayName)} ${change.fromValue} → ${change.toValue}`;
    case 'homeTeamName':
    case 'awayTeamName':
      return `Name ${change.fromValue} → ${change.toValue}`;
    case 'period':
      return `${change.fromValue} → ${change.toValue}`;
    case 'clock_start':
      return `Clock started at ${change.toValue}`;
    case 'clock_pause':
      return `Clock paused at ${change.toValue}`;
    case 'clock_reset':
      return `Clock reset to ${change.toValue}`;
    default:
      return `Clock ${change.fromValue} → ${change.toValue}`;
  }
}

function line(change: ScoreboardChangeRecord, homeName: string, awayName: string): string {
  const by = change.editedBy ? ` · by ${change.editedBy}` : '';
  return `${when(change.createdAt)} · ${change.matchClockLabel} · ${what(change, homeName, awayName)}${by}`;
}

export function ScoreboardChangeList({ changes, homeName, awayName }: ScoreboardChangeListProps) {
  const halves = arrangeScoreHistory(changes);
  if (halves.length === 0) return null;

  return (
    <div data-testid="list-score-changes" className="mt-4 space-y-3 text-xs text-white" aria-label="Score changes">
      {halves.map((half) => (
        <section key={half.period} data-testid={`history-${half.period}`}>
          <h4 className="font-semibold uppercase tracking-wide text-white/70">{half.period}</h4>
          {half.scores.length > 0 && (
            <ul className="mt-1 space-y-1">
              {half.scores.map((change) => (
                <li key={change.id}>{line(change, homeName, awayName)}</li>
              ))}
            </ul>
          )}
          {half.clocks.length > 0 && (
            <details className="mt-1 text-white/50">
              <summary className="cursor-pointer">Clock ({half.clocks.length})</summary>
              <ul className="mt-1 space-y-1">
                {half.clocks.map((change) => (
                  <li key={change.id}>{line(change, homeName, awayName)}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}
    </div>
  );
}

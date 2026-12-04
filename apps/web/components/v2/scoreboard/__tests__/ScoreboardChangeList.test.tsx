import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ScoreboardChangeRecord } from '@/lib/api/scoreboard/scoreboardChangeApi';
import { ScoreboardChangeList } from '../ScoreboardChangeList';

const row = (over: Partial<ScoreboardChangeRecord>): ScoreboardChangeRecord => ({
  id: Math.random().toString(36),
  field: 'homeScore',
  fromValue: '0',
  toValue: '1',
  matchClockLabel: '12:30',
  periodLabel: '1st Half',
  editedBy: 'Acel P.',
  createdAt: '2026-12-04T19:00:00.000Z',
  ...over,
});

describe('ScoreboardChangeList', () => {
  it('says who made each change', () => {
    render(<ScoreboardChangeList homeName="Tigers" awayName="Bears" changes={[row({})]} />);
    expect(screen.getByTestId('list-score-changes')).toHaveTextContent('TIG 0 → 1 · by Acel P.');
  });

  it('describes half, team name and clock actions', () => {
    render(
      <ScoreboardChangeList
        homeName="Tigers"
        awayName="Bears"
        changes={[
          row({ field: 'period', fromValue: '1st Half', toValue: '2nd Half', periodLabel: '2nd Half', editedBy: 'Coach' }),
          row({ field: 'homeTeamName', fromValue: 'Home', toValue: 'Tigers', periodLabel: '2nd Half' }),
          row({ field: 'clock_pause', fromValue: '10:00', toValue: '10:00', periodLabel: '2nd Half' }),
          row({ field: 'clock_reset', fromValue: '10:00', toValue: '00:00', periodLabel: '2nd Half', editedBy: 'Coach' }),
        ]}
      />,
    );
    const list = screen.getByTestId('list-score-changes');
    expect(list).toHaveTextContent('1st Half → 2nd Half · by Coach');
    expect(list).toHaveTextContent('Name Home → Tigers · by Acel P.');
    expect(list).toHaveTextContent('Clock paused at 10:00 · by Acel P.');
    expect(list).toHaveTextContent('Clock reset to 00:00 · by Coach');
  });
});

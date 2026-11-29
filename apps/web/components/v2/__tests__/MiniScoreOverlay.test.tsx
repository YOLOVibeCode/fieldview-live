import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import { MiniScoreOverlay } from '../scoreboard/MiniScoreOverlay';
import type { OverlayCrowdsourceProps } from '../scoreboard/overlayCrowdsource';
import type { TeamData } from '../scoreboard/Scoreboard';

const homeTeam: TeamData = {
  name: 'Eagles',
  abbreviation: 'EAG',
  score: 14,
  color: '#003366',
};

const awayTeam: TeamData = {
  name: 'Hawks',
  abbreviation: 'HWK',
  score: 7,
  color: '#CC0000',
};

function crowdsource(
  overrides: Partial<OverlayCrowdsourceProps> = {}
): OverlayCrowdsourceProps {
  return {
    enabled: true,
    onTapTeam: vi.fn(),
    onTapPeriod: vi.fn(),
    onConfirmPending: vi.fn(),
    ...overrides,
  };
}

describe('MiniScoreOverlay', () => {
  describe('period and clock contract', () => {
    it('shows period and clock when both are provided', () => {
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="Q2"
          time="08:12"
        />
      );
      expect(screen.getByTestId('overlay-period')).toHaveTextContent('Q2');
      expect(screen.getByTestId('overlay-clock')).toHaveTextContent('08:12');
    });

    it('shows period only when time is omitted (clockless sport)', () => {
      render(
        <MiniScoreOverlay homeTeam={homeTeam} awayTeam={awayTeam} period="Top 3rd" />
      );
      expect(screen.getByTestId('overlay-period')).toHaveTextContent('Top 3rd');
      expect(screen.queryByTestId('overlay-clock')).not.toBeInTheDocument();
    });
  });

  describe('display-only (crowdsource off)', () => {
    it('tapping the clock opens the linesman time sheet', () => {
      const onEditClock = vi.fn();
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="1st Half"
          time="18:40"
          onEditClock={onEditClock}
        />
      );
      fireEvent.click(screen.getByTestId('btn-overlay-clock'));
      expect(onEditClock).toHaveBeenCalledTimes(1);
    });

    it('tapping the half opens the half picker when editing is allowed', () => {
      const onEditPeriod = vi.fn();
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="1st Half"
          time="00:00"
          onEditPeriod={onEditPeriod}
        />
      );
      fireEvent.click(screen.getByTestId('btn-change-half'));
      expect(onEditPeriod).toHaveBeenCalledTimes(1);
    });

    it('does not offer a half button when editing is off', () => {
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="1st Half"
          time="00:00"
        />
      );
      expect(screen.queryByTestId('btn-change-half')).not.toBeInTheDocument();
    });

    it('tapping a score number commits that score when editing is allowed', async () => {
      const onCommitScore = vi.fn();
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="2nd Half"
          time="00:00"
          onCommitScore={onCommitScore}
        />
      );
      const [homeNumber] = screen.getAllByTestId('btn-inline-score');
      fireEvent.click(homeNumber);
      const input = screen.getByTestId('input-inline-score');
      fireEvent.change(input, { target: { value: '3' } });
      fireEvent.blur(input);
      await waitFor(() => expect(onCommitScore).toHaveBeenCalledWith('home', 3));
    });

    it('draws a highlight stripe on the jersey patch', () => {
      render(
        <MiniScoreOverlay
          homeTeam={{ ...homeTeam, highlight: '#1D4ED8' }}
          awayTeam={{ ...awayTeam, highlight: '#16A34A' }}
          period="1st Half"
          time="00:00"
        />
      );
      const stripes = screen.getAllByTestId('jersey-highlight');
      expect(stripes).toHaveLength(2);
      expect(stripes[0]).toHaveStyle({ backgroundColor: '#1D4ED8' });
      expect(stripes[1]).toHaveStyle({ backgroundColor: '#16A34A' });
    });

    it('puts a jersey patch to the right of each team name', () => {
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="1st Half"
          time="00:00"
        />
      );
      const patches = screen.getAllByTestId('jersey-patch');
      expect(patches).toHaveLength(2);
      expect(patches[0]).toHaveStyle({ backgroundColor: homeTeam.color });
      expect(patches[1]).toHaveStyle({ backgroundColor: awayTeam.color });
    });

    it('does not render overlay tap targets', () => {
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="Q2"
          time="08:12"
        />
      );
      expect(screen.queryByTestId('btn-overlay-team-home')).not.toBeInTheDocument();
      expect(screen.queryByTestId('btn-overlay-team-away')).not.toBeInTheDocument();
      expect(screen.queryByTestId('btn-overlay-period')).not.toBeInTheDocument();
    });
  });

  describe('crowdsource taps', () => {
    it('tapping home reports for home', () => {
      const cs = crowdsource();
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="Q2"
          time="08:12"
          crowdsource={cs}
        />
      );
      fireEvent.click(screen.getByTestId('btn-overlay-team-home'));
      expect(cs.onTapTeam).toHaveBeenCalledWith('home');
      expect(cs.onTapPeriod).not.toHaveBeenCalled();
    });

    it('tapping away reports for away', () => {
      const cs = crowdsource();
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          crowdsource={cs}
        />
      );
      fireEvent.click(screen.getByTestId('btn-overlay-team-away'));
      expect(cs.onTapTeam).toHaveBeenCalledWith('away');
    });

    it('tapping period/clock opens period events', () => {
      const cs = crowdsource();
      render(
        <MiniScoreOverlay
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period="Q2"
          time="08:12"
          crowdsource={cs}
        />
      );
      fireEvent.click(screen.getByTestId('btn-overlay-period'));
      expect(cs.onTapPeriod).toHaveBeenCalledTimes(1);
    });
  });

  describe('pending confirm chip', () => {
    const pending = {
      id: '11111111-1111-4111-8111-111111111111',
      label: 'Touchdown',
      team: 'home' as const,
      confirmationCount: 1,
      confirmationNeeded: 2,
      reportedByViewerId: 'viewer-a',
    };

    it('lets another viewer confirm in one tap', () => {
      const cs = crowdsource({ pendingEvent: pending, viewerId: 'viewer-b' });
      render(
        <MiniScoreOverlay homeTeam={homeTeam} awayTeam={awayTeam} crowdsource={cs} />
      );
      expect(screen.getByTestId('chip-pending-event')).toHaveTextContent('Touchdown');
      fireEvent.click(screen.getByTestId('btn-confirm-pending-event'));
      expect(cs.onConfirmPending).toHaveBeenCalledWith(pending.id);
    });

    it('hides confirm for the reporter', () => {
      const cs = crowdsource({ pendingEvent: pending, viewerId: 'viewer-a' });
      render(
        <MiniScoreOverlay homeTeam={homeTeam} awayTeam={awayTeam} crowdsource={cs} />
      );
      expect(screen.getByTestId('chip-pending-event')).toBeInTheDocument();
      expect(screen.queryByTestId('btn-confirm-pending-event')).not.toBeInTheDocument();
    });
  });
});

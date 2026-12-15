/**
 * On a phone held upright the stream page is video plus tabs, too tight for a schedule. Its
 * Schedule tab opens the team's schedule page; the schedule itself stays mounted out of sight so
 * it can still move parents to the one live game.
 */

import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PortraitStreamLayout } from '@/components/v2/layout/PortraitStreamLayout';

import {
  ScheduleSlotProvider,
  TeamScheduleLink,
  teamSchedulePath,
  usePortraitScheduleSlot,
  useReportScheduleSlot,
} from '../ScheduleSlot';

const TEAM = { name: 'TCHS', abbreviation: 'TCH', score: 0, color: '#003366' };

function layout(over: Partial<React.ComponentProps<typeof PortraitStreamLayout>> = {}) {
  return (
    <PortraitStreamLayout
      videoSection={<div>video</div>}
      homeTeam={TEAM}
      awayTeam={{ ...TEAM, name: 'Lamar' }}
      scoreboardEnabled={false}
      scoreboardEditable={false}
      chatContent={<div data-testid="chat-body">chat</div>}
      chatMessageCount={0}
      chatEnabled
      bookmarkContent={<div>bookmarks</div>}
      bookmarkCount={0}
      bookmarksAvailable={false}
      {...over}
    />
  );
}

describe('PortraitStreamLayout Schedule tab', () => {
  it('links to the schedule page when there is one, and keeps chat on screen', () => {
    render(layout({ scheduleContent: <div data-testid="schedule-body" />, scheduleHref: '/direct/tchs/schedule' }));

    expect(screen.getByTestId('portrait-tab-schedule')).toHaveAttribute('href', '/direct/tchs/schedule');
    expect(screen.getByTestId('portrait-tab-schedule')).toHaveTextContent('Schedule');
    expect(screen.getByTestId('chat-body')).toBeInTheDocument();
  });

  it('keeps the schedule mounted but out of sight under the video', () => {
    render(layout({ scheduleContent: <div data-testid="schedule-body" />, scheduleHref: '/direct/tchs/schedule' }));

    expect(screen.getByTestId('schedule-body')).toBeInTheDocument();
    expect(screen.getByTestId('portrait-schedule-watcher')).toHaveClass('hidden');
  });

  it('has no Schedule tab when the team has nothing on its schedule', () => {
    render(layout({ scheduleContent: <div data-testid="schedule-body" />, scheduleHref: null }));

    expect(screen.queryByTestId('portrait-tab-schedule')).not.toBeInTheDocument();
    expect(screen.getByTestId('schedule-body')).toBeInTheDocument();
  });

  it('shows the tab bar for the Schedule tab alone, even with chat off', () => {
    render(layout({ chatEnabled: false, scheduleHref: '/direct/tchs/schedule' }));

    expect(screen.getByTestId('portrait-tab-schedule')).toBeInTheDocument();
  });
});

describe('usePortraitScheduleSlot', () => {
  it('starts with no schedule page and follows what the schedule reports', () => {
    const { result } = renderHook(() => usePortraitScheduleSlot());
    expect(result.current.scheduleHref).toBeNull();

    act(() => result.current.report('/direct/tchs/schedule'));
    expect(result.current.scheduleHref).toBe('/direct/tchs/schedule');

    act(() => result.current.report(null));
    expect(result.current.scheduleHref).toBeNull();
  });
});

describe('reporting into the slot', () => {
  function Reporter({ href }: { href: string | null }) {
    useReportScheduleSlot(href);
    return null;
  }

  it('does nothing outside the phone layout', () => {
    expect(() => render(<Reporter href="/direct/tchs/schedule" />)).not.toThrow();
  });

  it('reports the schedule page, and withdraws it on unmount', () => {
    const report = vi.fn();
    const view = render(
      <ScheduleSlotProvider report={report}>
        <Reporter href="/direct/tchs/schedule" />
      </ScheduleSlotProvider>
    );
    expect(report).toHaveBeenLastCalledWith('/direct/tchs/schedule');

    view.unmount();
    expect(report).toHaveBeenLastCalledWith(null);
  });

  it("a game page's link back goes to the schedule page and offers the tab", () => {
    const report = vi.fn();
    render(
      <ScheduleSlotProvider report={report}>
        <TeamScheduleLink parentSlug="tchs" />
      </ScheduleSlotProvider>
    );

    expect(report).toHaveBeenLastCalledWith('/direct/tchs/schedule');
    expect(screen.getByTestId('link-team-schedule')).toHaveAttribute('href', '/direct/tchs/schedule');
    expect(screen.getByTestId('link-team-schedule')).toHaveTextContent('All TCHS games');
  });

  it('builds the schedule page address from the team slug', () => {
    expect(teamSchedulePath('tchs')).toBe('/direct/tchs/schedule');
  });
});

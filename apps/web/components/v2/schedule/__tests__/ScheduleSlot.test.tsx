/**
 * On a phone held upright the page is a fixed layout of tabs. The team schedule tells that
 * layout when it has something to show, so a Games tab appears (and opens first on a team page).
 */

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PortraitStreamLayout } from '@/components/v2/layout/PortraitStreamLayout';
import type { PortraitTab } from '@/components/v2/layout/PortraitStreamLayout';

import {
  ScheduleSlotProvider,
  TeamScheduleLink,
  usePortraitScheduleTab,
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

describe('PortraitStreamLayout Games tab', () => {
  it('offers a Games tab when the schedule has something to show', () => {
    const onTabChange = vi.fn();
    render(
      layout({
        gamesContent: <div data-testid="schedule-body">schedule</div>,
        gamesAvailable: true,
        activeTab: 'chat',
        onTabChange,
      })
    );

    fireEvent.click(screen.getByTestId('portrait-tab-games'));
    expect(onTabChange).toHaveBeenCalledWith('games');
  });

  it('shows the schedule on the Games tab and hides chat', () => {
    render(
      layout({
        gamesContent: <div data-testid="schedule-body">schedule</div>,
        gamesAvailable: true,
        activeTab: 'games',
      })
    );

    expect(screen.getByTestId('portrait-games-panel')).not.toHaveClass('hidden');
    expect(screen.queryByTestId('chat-body')).not.toBeInTheDocument();
  });

  it('keeps the schedule mounted while another tab is open, so it can still move parents to a live game', () => {
    render(
      layout({
        gamesContent: <div data-testid="schedule-body">schedule</div>,
        gamesAvailable: true,
        activeTab: 'chat',
      })
    );

    expect(screen.getByTestId('schedule-body')).toBeInTheDocument();
    expect(screen.getByTestId('portrait-games-panel')).toHaveClass('hidden');
    expect(screen.getByTestId('chat-body')).toBeInTheDocument();
  });

  it('has no Games tab when the schedule is empty, and falls back to chat', () => {
    render(
      layout({
        gamesContent: <div data-testid="schedule-body" />,
        gamesAvailable: false,
        activeTab: 'games',
      })
    );

    expect(screen.queryByTestId('portrait-tab-games')).not.toBeInTheDocument();
    expect(screen.getByTestId('portrait-games-panel')).toHaveClass('hidden');
    expect(screen.getByTestId('chat-body')).toBeInTheDocument();
  });
});

describe('usePortraitScheduleTab', () => {
  function setup() {
    const setTab = vi.fn<[PortraitTab], void>();
    const hook = renderHook(() => usePortraitScheduleTab(setTab));
    return { setTab, hook };
  }

  it('opens the Games tab when a team schedule reports games', () => {
    const { setTab, hook } = setup();
    act(() => hook.result.current.report({ available: true, preferred: true }));

    expect(setTab).toHaveBeenCalledWith('games');
    expect(hook.result.current.gamesAvailable).toBe(true);
    expect(hook.result.current.defaultTab).toBe('games');
  });

  it('leaves the tab alone once the parent picked one', () => {
    const { setTab, hook } = setup();
    act(() => hook.result.current.pickTab('chat'));
    setTab.mockClear();
    act(() => hook.result.current.report({ available: true, preferred: true }));

    expect(setTab).not.toHaveBeenCalled();
    expect(hook.result.current.gamesAvailable).toBe(true);
  });

  it('offers the tab without opening it for a game page link', () => {
    const { setTab, hook } = setup();
    act(() => hook.result.current.report({ available: true, preferred: false }));

    expect(setTab).not.toHaveBeenCalled();
    expect(hook.result.current.gamesAvailable).toBe(true);
    expect(hook.result.current.defaultTab).toBe('chat');
  });
});

describe('reporting into the slot', () => {
  function Reporter({ available }: { available: boolean }) {
    useReportScheduleSlot(available, true);
    return null;
  }

  it('does nothing outside the phone layout', () => {
    expect(() => render(<Reporter available />)).not.toThrow();
  });

  it('reports availability, and withdraws it on unmount', () => {
    const report = vi.fn();
    const view = render(
      <ScheduleSlotProvider report={report}>
        <Reporter available />
      </ScheduleSlotProvider>
    );
    expect(report).toHaveBeenLastCalledWith({ available: true, preferred: true });

    view.unmount();
    expect(report).toHaveBeenLastCalledWith({ available: false, preferred: false });
  });

  it('the game page link back to the schedule is offered but not opened first', () => {
    const report = vi.fn();
    render(
      <ScheduleSlotProvider report={report}>
        <TeamScheduleLink parentSlug="tchs" />
      </ScheduleSlotProvider>
    );

    expect(report).toHaveBeenLastCalledWith({ available: true, preferred: false });
    expect(screen.getByTestId('link-team-schedule')).toHaveAttribute('href', '/direct/tchs?all=1');
    expect(screen.getByTestId('link-team-schedule')).toHaveTextContent('All TCHS games');
  });
});

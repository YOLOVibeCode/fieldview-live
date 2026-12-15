'use client';

/**
 * On a phone held upright the stream page is a fixed set of tabs, so the team schedule gets its
 * own Games tab. The schedule tells the layout whether it has anything to show; the team page's
 * schedule also asks to be the tab that opens first.
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { PortraitTab } from '@/components/v2/layout/PortraitStreamLayout';

export interface ScheduleSlotReport {
  /** There is something worth a tab. */
  available: boolean;
  /** Open the Games tab first (the team page). A game page's link back does not ask for this. */
  preferred: boolean;
}

type Report = (report: ScheduleSlotReport) => void;

const ScheduleSlotContext = createContext<Report | null>(null);

export function ScheduleSlotProvider({ report, children }: { report: Report; children: ReactNode }) {
  return <ScheduleSlotContext.Provider value={report}>{children}</ScheduleSlotContext.Provider>;
}

/** Outside the phone layout there is no provider, and this does nothing. */
export function useReportScheduleSlot(available: boolean, preferred: boolean): void {
  const report = useContext(ScheduleSlotContext);
  useEffect(() => {
    if (!report) return;
    report({ available, preferred });
    return () => report({ available: false, preferred: false });
  }, [report, available, preferred]);
}

/** The phone layout's side: whether to offer the Games tab, and opening it first until the parent picks a tab. */
export function usePortraitScheduleTab(setTab: (tab: PortraitTab) => void) {
  const [slot, setSlot] = useState<ScheduleSlotReport>({ available: false, preferred: false });
  const picked = useRef(false);

  const report = useCallback(
    (next: ScheduleSlotReport) => {
      setSlot((prev) => (prev.available === next.available && prev.preferred === next.preferred ? prev : next));
      if (next.available && next.preferred && !picked.current) setTab('games');
    },
    [setTab]
  );

  const pickTab = useCallback(
    (tab: PortraitTab) => {
      picked.current = true;
      setTab(tab);
    },
    [setTab]
  );

  const defaultTab: PortraitTab = slot.available && slot.preferred ? 'games' : 'chat';
  return { gamesAvailable: slot.available, report, pickTab, defaultTab };
}

/** A game page's way back to the whole schedule. */
export function TeamScheduleLink({ parentSlug }: { parentSlug: string }) {
  useReportScheduleSlot(true, false);
  return (
    <p className="px-4 py-2 text-sm">
      <a href={`/direct/${parentSlug}?all=1`} data-testid="link-team-schedule" className="text-primary underline">
        All {parentSlug.toUpperCase()} games
      </a>
    </p>
  );
}

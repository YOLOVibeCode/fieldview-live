'use client';

/**
 * On a phone held upright the stream page is a fixed layout of video and tabs, too tight for a
 * schedule. Its Schedule tab opens the team's schedule page instead. The schedule (or a game
 * page's link back to it) tells the layout where that page is, and only when there is one to show.
 */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

/** The team's schedule page: every game, no video. */
export function teamSchedulePath(parentSlug: string): string {
  return `/direct/${encodeURIComponent(parentSlug)}/schedule`;
}

type Report = (scheduleHref: string | null) => void;

const ScheduleSlotContext = createContext<Report | null>(null);

export function ScheduleSlotProvider({ report, children }: { report: Report; children: ReactNode }) {
  return <ScheduleSlotContext.Provider value={report}>{children}</ScheduleSlotContext.Provider>;
}

/** Outside the phone layout there is no provider, and this does nothing. */
export function useReportScheduleSlot(scheduleHref: string | null): void {
  const report = useContext(ScheduleSlotContext);
  useEffect(() => {
    if (!report) return;
    report(scheduleHref);
    return () => report(null);
  }, [report, scheduleHref]);
}

/** The phone layout's side: where its Schedule tab should go, if anywhere. */
export function usePortraitScheduleSlot() {
  const [scheduleHref, setScheduleHref] = useState<string | null>(null);
  const report = useCallback((href: string | null) => setScheduleHref(href), []);
  return { scheduleHref, report };
}

/** A game page's way back to the whole schedule. */
export function TeamScheduleLink({ parentSlug }: { parentSlug: string }) {
  const href = teamSchedulePath(parentSlug);
  useReportScheduleSlot(href);
  return (
    <p className="px-4 py-2 text-sm">
      <a href={href} data-testid="link-team-schedule" className="text-primary underline">
        All {parentSlug.toUpperCase()} games
      </a>
    </p>
  );
}

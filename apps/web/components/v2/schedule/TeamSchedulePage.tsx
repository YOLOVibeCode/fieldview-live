'use client';

/** The schedule page's frame: the team's name, a way back to its stream, then the schedule. */

import { TeamSchedule } from './TeamSchedule';

export function TeamSchedulePage({ parentSlug }: { parentSlug: string }) {
  const team = parentSlug.toUpperCase();
  return (
    <main
      data-testid={`page-schedule-${parentSlug}`}
      className="min-h-[100dvh] bg-gradient-to-b from-black via-gray-900 to-black text-white"
    >
      <header className="sticky top-0 z-10 border-b border-white/10 bg-black/75 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/50">Schedule</p>
            <h1 className="truncate text-xl font-bold leading-tight">{team}</h1>
          </div>
          <a
            href={`/direct/${encodeURIComponent(parentSlug)}?all=1`}
            data-testid="link-team-stream"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 text-sm font-medium text-white/85 active:bg-white/10"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
              <path d="M2 6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1.5l3.3-2A1 1 0 0 1 18.8 6.4v7.2a1 1 0 0 1-1.5.9l-3.3-2V14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6Z" />
            </svg>
            {team} stream
          </a>
        </div>
      </header>

      <TeamSchedule
        parentSlug={parentSlug}
        variant="page"
        emptyState={
          <p data-testid="schedule-empty" className="px-4 py-16 text-center text-white/60">
            No games on the schedule yet.
          </p>
        }
      />
    </main>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { apiRequest } from '@/lib/api-client';
import type { SeasonPassOffer } from '@/lib/season-pass';

/** One game as the public schedule describes it (never carries the stream link). */
export interface ScheduleGame {
  slug: string;
  title: string;
  path: string;
  startsAt: string | null;
  endsAt: string | null;
  /** upcoming | starting_soon | live | past */
  state: 'upcoming' | 'starting_soon' | 'live' | 'past';
  hasStream: boolean;
  homeTeam: string | null;
  awayTeam: string | null;
  homeColor: string | null;
  homeAccent: string | null;
  awayColor: string | null;
  awayAccent: string | null;
  score: { home: number; away: number } | null;
  paid: boolean;
  priceInCents: number;
}

interface SchedulePage {
  games: ScheduleGame[];
  nextCursor: string | null;
  /** The team page's season pass, while it is on sale. */
  seasonPass?: SeasonPassOffer | null;
}

/** How often "on now" is checked again while the page is open. */
const LIVE_REFRESH_MS = 30_000;
const PAST_PAGE_SIZE = 10;

export interface TeamSchedule {
  loaded: boolean;
  live: ScheduleGame[];
  upcoming: ScheduleGame[];
  past: ScheduleGame[];
  hasPast: boolean;
  pastOpen: boolean;
  pastHasMore: boolean;
  loadingPast: boolean;
  togglePast: () => void;
  loadMorePast: () => void;
  seasonPass: SeasonPassOffer | null;
}

export function useTeamSchedule(parentSlug: string): TeamSchedule {
  const base = `/api/public/direct/${encodeURIComponent(parentSlug)}/games`;
  const [loaded, setLoaded] = useState(false);
  const [live, setLive] = useState<ScheduleGame[]>([]);
  const [upcoming, setUpcoming] = useState<ScheduleGame[]>([]);
  const [hasPast, setHasPast] = useState(false);
  const [past, setPast] = useState<ScheduleGame[]>([]);
  const [pastCursor, setPastCursor] = useState<string | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  const [loadingPast, setLoadingPast] = useState(false);
  const [seasonPass, setSeasonPass] = useState<SeasonPassOffer | null>(null);
  const pastStarted = useRef(false);

  const get = useCallback(
    (query: string) => apiRequest<SchedulePage>(`${base}?${query}`, { method: 'GET' }),
    [base]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [on, next, probe] = await Promise.all([
          get('section=live&limit=50'),
          get('section=upcoming&limit=50'),
          get('section=past&limit=1'),
        ]);
        if (cancelled) return;
        setLive(on.games);
        setUpcoming(next.games);
        setHasPast(probe.games.length > 0);
        setSeasonPass(next.seasonPass ?? null);
      } catch {
        // A schedule that cannot load must never break the page it sits on.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [get]);

  useEffect(() => {
    const timer = setInterval(() => {
      void get('section=live&limit=50')
        .then((on) => setLive(on.games))
        .catch(() => undefined);
    }, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [get]);

  const loadPast = useCallback(
    async (cursor: string | null) => {
      setLoadingPast(true);
      try {
        const page = await get(`section=past&limit=${PAST_PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        setPast((rows) => (cursor ? [...rows, ...page.games] : page.games));
        setPastCursor(page.nextCursor);
      } catch {
        setPastCursor(null);
      } finally {
        setLoadingPast(false);
      }
    },
    [get]
  );

  const togglePast = useCallback(() => {
    setPastOpen((open) => !open);
    if (!pastStarted.current) {
      pastStarted.current = true;
      void loadPast(null);
    }
  }, [loadPast]);

  const loadMorePast = useCallback(() => {
    if (pastCursor && !loadingPast) void loadPast(pastCursor);
  }, [pastCursor, loadingPast, loadPast]);

  return {
    loaded,
    live,
    upcoming,
    past,
    hasPast,
    pastOpen,
    pastHasMore: pastCursor !== null,
    loadingPast,
    togglePast,
    loadMorePast,
    seasonPass,
  };
}

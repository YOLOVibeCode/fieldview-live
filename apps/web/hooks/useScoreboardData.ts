/**
 * useScoreboardData Hook
 *
 * Fetches scoreboard data from API and provides it in v2 Scoreboard format.
 * Uses SSE for real-time push updates, with polling as fallback.
 * 
 * Refactored to use centralized scoreboardApi client with retry logic and error handling.
 *
 * Usage:
 * ```tsx
 * const scoreboard = useScoreboardData({ slug: 'tchs', enabled: true });
 *
 * <Scoreboard
 *   homeTeam={scoreboard.homeTeam}
 *   awayTeam={scoreboard.awayTeam}
 *   period={scoreboard.period}
 *   time={scoreboard.time}
 *   editable={canEdit}
 *   onScoreUpdate={scoreboard.updateScore}
 * />
 * ```
 */

'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { TeamData } from '@/components/v2/scoreboard/Scoreboard';
import { scoreboardApi } from '@/lib/api/scoreboard';
import { ApiError } from '@/lib/api-client';
import { PeriodLabeler, resolveClockSeconds, formatClock, sportRegistry } from '@fieldview/data-model';
import type { ScoreboardData as ApiScoreboardData } from '@/lib/api/scoreboard/types';

interface UseScoreboardDataOptions {
  slug: string | null;
  enabled?: boolean;
  pollInterval?: number; // milliseconds (fallback when SSE disconnects)
  viewerToken?: string | null;
  adminToken?: string | null;
  allowAnonymousEdit?: boolean;
}

interface ScoreboardData {
  homeTeam: TeamData;
  awayTeam: TeamData;
  period?: string;
  time?: string;
  sportId?: string;
  isLoading: boolean;
  error: string | null;
}

interface UseScoreboardDataReturn extends ScoreboardData {
  updateScore: (team: 'home' | 'away', newScore: number) => Promise<void>;
  setClock: (clockSeconds: number) => Promise<void>;
  setPeriod: (period: number) => Promise<void>;
  /** Start or pause the clock (the crowd may, when the coach allows it). */
  runClock: (action: 'start' | 'pause') => Promise<void>;
  clockRunning: boolean;
  refresh: () => Promise<void>;
  saveError: string | null;
}

/**
 * Apply scoreboard data from API to local state setters.
 * All raw clock fields are now carried in `ScoreboardData` by `scoreboardApi`.
 */
function applyScoreboardData(
  data: ApiScoreboardData,
  setHomeTeam: React.Dispatch<React.SetStateAction<TeamData>>,
  setAwayTeam: React.Dispatch<React.SetStateAction<TeamData>>,
  setPeriod: React.Dispatch<React.SetStateAction<string | undefined>>,
  setTime: React.Dispatch<React.SetStateAction<string | undefined>>,
  setSportId: React.Dispatch<React.SetStateAction<string | undefined>>,
  setClockMode: React.Dispatch<React.SetStateAction<string | undefined>>,
  setBaseClockSeconds: React.Dispatch<React.SetStateAction<number | undefined>>,
  setClockStartedAt: React.Dispatch<React.SetStateAction<string | null | undefined>>,
  setClockDirection: React.Dispatch<React.SetStateAction<'up' | 'down' | 'none'>>,
  setHideClock: React.Dispatch<React.SetStateAction<boolean>>,
) {
  setHomeTeam(data.homeTeam);
  setAwayTeam(data.awayTeam);
  setPeriod(data.period);
  setTime(data.time);
  setSportId(data.sportId);
  setClockMode(data.clockMode);
  setBaseClockSeconds(data.clockSeconds);
  setClockStartedAt(data.clockStartedAt);
  setClockDirection(data.clockDirection ?? 'up');
  setHideClock(data.hideClock ?? false);
}

/**
 * Hook to fetch and manage scoreboard data
 */
export function useScoreboardData({
  slug,
  enabled = true,
  pollInterval = 30000, // 30s fallback poll (SSE provides real-time)
  viewerToken,
  adminToken,
  allowAnonymousEdit = false,
}: UseScoreboardDataOptions): UseScoreboardDataReturn {
  const [homeTeam, setHomeTeam] = useState<TeamData>({
    name: 'Home',
    score: 0,
    color: '#3B82F6',
  });

  const [awayTeam, setAwayTeam] = useState<TeamData>({
    name: 'Away',
    score: 0,
    color: '#EF4444',
  });

  const [period, setPeriodState] = useState<string | undefined>(undefined);
  const [time, setTime] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const sseConnectedRef = useRef(false);
  
  // Raw clock data for live ticking
  const [sportId, setSportId] = useState<string | undefined>(undefined);
  const [clockMode, setClockMode] = useState<string | undefined>(undefined);
  const [baseClockSeconds, setBaseClockSeconds] = useState<number | undefined>(undefined);
  const [clockStartedAt, setClockStartedAt] = useState<string | null | undefined>(undefined);
  const [clockDirection, setClockDirection] = useState<'up' | 'down' | 'none'>('up');
  const writeAuth = useMemo(
    () => ({ viewerToken: viewerToken || undefined, adminToken: adminToken || undefined }),
    [viewerToken, adminToken],
  );
  const [hideClock, setHideClock] = useState(false);

  /**
   * Fetch scoreboard data from API (initial load + fallback poll)
   * Now uses centralized scoreboardApi with retry logic
   */
  const fetchScoreboard = useCallback(async () => {
    if (!slug || !enabled) return;

    try {
      setIsLoading(true);
      setError(null);

      const data = await scoreboardApi.fetch(slug);
      applyScoreboardData(
        data,
        setHomeTeam,
        setAwayTeam,
        setPeriodState,
        setTime,
        setSportId,
        setClockMode,
        setBaseClockSeconds,
        setClockStartedAt,
        setClockDirection,
        setHideClock,
      );
    } catch (err) {
      console.error('[Scoreboard] Fetch error:', err);
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unknown error');
      }
    } finally {
      setIsLoading(false);
    }
  }, [slug, enabled]);

  /**
   * Update score (for editable scoreboards)
   * Now uses centralized scoreboardApi with retry logic and user-friendly errors
   */
  const updateScore = useCallback(async (team: 'home' | 'away', newScore: number) => {
    if (!slug) {
      throw new Error('No slug available');
    }
    if (!adminToken && !viewerToken && !allowAnonymousEdit) {
      throw new Error('Authentication required to update score');
    }

    try {
      const data = await scoreboardApi.updateScore(slug, team, newScore, {
        viewerToken: viewerToken || undefined,
        adminToken: adminToken || undefined,
      });

      // Clear any previous save error on success
      setSaveError(null);

      // Update local state optimistically
      if (team === 'home') {
        setHomeTeam(prev => ({ ...prev, score: newScore }));
      } else {
        setAwayTeam(prev => ({ ...prev, score: newScore }));
      }

      // SSE will push the server-confirmed value; no need for explicit refresh
      // If SSE is disconnected, the fallback poll will catch it
    } catch (err) {
      console.error('[Scoreboard] Update error:', err);
      const errorMessage = err instanceof ApiError
        ? err.message
        : err instanceof Error
        ? err.message
        : 'Score update failed';
      setSaveError(errorMessage);
      throw err;
    }
  }, [slug, viewerToken, adminToken, allowAnonymousEdit]);

  const setClock = useCallback(async (clockSeconds: number) => {
    if (!slug) {
      throw new Error('No slug available');
    }
    try {
      const data = await scoreboardApi.setClock(slug, clockSeconds, writeAuth);
      setSaveError(null);
      applyScoreboardData(
        data,
        setHomeTeam,
        setAwayTeam,
        setPeriodState,
        setTime,
        setSportId,
        setClockMode,
        setBaseClockSeconds,
        setClockStartedAt,
        setClockDirection,
        setHideClock,
      );
    } catch (err) {
      const errorMessage = err instanceof ApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Clock update failed';
      setSaveError(errorMessage);
      throw err;
    }
  }, [slug, writeAuth]);

  const runClock = useCallback(async (action: 'start' | 'pause') => {
    if (!slug) {
      throw new Error('No slug available');
    }
    try {
      await scoreboardApi.runClock(slug, action, writeAuth);
      setSaveError(null);
      // SSE pushes the new clock; fetch in case it is disconnected.
      if (!sseConnectedRef.current) await fetchScoreboard();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Clock update failed';
      setSaveError(errorMessage);
      throw err;
    }
  }, [slug, writeAuth, fetchScoreboard]);

  const setPeriod = useCallback(async (period: number) => {
    if (!slug) {
      throw new Error('No slug available');
    }
    try {
      const data = await scoreboardApi.setPeriod(slug, period, writeAuth);
      setSaveError(null);
      const label = data.period
        ?? (sportId ? new PeriodLabeler(sportRegistry).formatPeriod(sportId, period) : undefined);
      if (label) setPeriodState(label);
    } catch (err) {
      const errorMessage = err instanceof ApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Half update failed';
      setSaveError(errorMessage);
      throw err;
    }
  }, [slug, sportId, writeAuth]);

  /**
   * SSE subscription for real-time scoreboard push
   * Now uses scoreboardApi.streamUpdates() with disconnect/reconnect callbacks
   */
  useEffect(() => {
    if (!enabled || !slug) return;

    const cleanup = scoreboardApi.streamUpdates(
      slug,
      (data) => {
        applyScoreboardData(
          data,
          setHomeTeam,
          setAwayTeam,
          setPeriodState,
          setTime,
          setSportId,
          setClockMode,
          setBaseClockSeconds,
          setClockStartedAt,
          setClockDirection,
          setHideClock,
        );
      },
      {
        onDisconnect: () => {
          sseConnectedRef.current = false;
        },
        onReconnect: () => {
          sseConnectedRef.current = true;
        },
      }
    );

    return () => {
      sseConnectedRef.current = false;
      cleanup();
    };
  }, [enabled, slug]);

  /**
   * Live clock tick effect
   * Updates displayed time every 1s when clockMode === 'running'
   */
  useEffect(() => {
    if (clockMode !== 'running' || baseClockSeconds === undefined || !clockStartedAt || hideClock) {
      return;
    }

    const interval = setInterval(() => {
      const resolved = resolveClockSeconds({
        mode: 'running',
        clockDirection,
        clockSeconds: baseClockSeconds,
        clockStartedAt,
      });
      setTime(formatClock(resolved));
    }, 1000);

    return () => clearInterval(interval);
  }, [clockMode, baseClockSeconds, clockStartedAt, clockDirection, hideClock]);

  /**
   * Initial fetch + fallback polling (only when SSE is disconnected)
   */
  useEffect(() => {
    if (!enabled || !slug) return;

    // Always do an initial fetch for immediate data
    fetchScoreboard();

    // Fallback poll — only fires if SSE drops
    const interval = setInterval(() => {
      if (!sseConnectedRef.current) {
        fetchScoreboard();
      }
    }, pollInterval);

    return () => clearInterval(interval);
  }, [fetchScoreboard, pollInterval, enabled, slug]);

  return {
    homeTeam,
    awayTeam,
    period,
    time,
    sportId,
    isLoading,
    error,
    saveError,
    updateScore,
    setClock,
    setPeriod,
    runClock,
    clockRunning: clockMode === 'running',
    refresh: fetchScoreboard,
  };
}

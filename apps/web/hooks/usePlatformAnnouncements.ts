/**
 * Announcements from FieldView, for every team and game page.
 *
 * The page asks for the active list when it opens, once a minute after that, and when
 * the tab comes back into view, so a new announcement reaches everyone within about a
 * minute, signed in or not. A viewer can close the banner; that is remembered per
 * announcement on this device.
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { apiClient, type PlatformAnnouncement } from '@/lib/api-client';

const DISMISSED_KEY = 'fieldview_announcements_dismissed';
const DISMISSED_KEEP = 50;
const DEFAULT_INTERVAL_MS = 60_000;

function readDismissed(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export interface UsePlatformAnnouncementsOptions {
  enabled?: boolean;
  intervalMs?: number;
  /** Injected in tests. */
  fetchAnnouncements?: () => Promise<{ announcements: PlatformAnnouncement[] }>;
}

export interface UsePlatformAnnouncementsReturn {
  /** Everything to show now, newest first (the chat lists these). */
  announcements: PlatformAnnouncement[];
  /** The newest one this viewer has not closed (the banner shows this), or null. */
  banner: PlatformAnnouncement | null;
  dismiss: (id: string) => void;
}

export function usePlatformAnnouncements({
  enabled = true,
  intervalMs = DEFAULT_INTERVAL_MS,
  fetchAnnouncements = apiClient.getAnnouncements,
}: UsePlatformAnnouncementsOptions = {}): UsePlatformAnnouncementsReturn {
  const [list, setList] = useState<PlatformAnnouncement[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  // Moves once a minute with the poll, so one that runs out between polls drops off too.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setDismissed(readDismissed());
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const load = () => {
      // News must never break the page it sits on: a failed call, in any form, is skipped.
      Promise.resolve()
        .then(fetchAnnouncements)
        .then((data) => {
          if (cancelled) return;
          setList(Array.isArray(data?.announcements) ? data.announcements : []);
          setNow(Date.now());
        })
        .catch(() => {
          // News is not worth an error on the page: keep what is showing and try again next time.
        });
    };

    load();
    const timer = setInterval(load, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, intervalMs, fetchAnnouncements]);

  const announcements = useMemo(
    () => list.filter((a) => !a.expiresAt || new Date(a.expiresAt).getTime() > now),
    [list, now],
  );

  const banner = useMemo(
    () => announcements.find((a) => !dismissed.includes(a.id)) ?? null,
    [announcements, dismissed],
  );

  const dismiss = useCallback((id: string) => {
    setDismissed((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id].slice(-DISMISSED_KEEP);
      try {
        localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable: closed for this visit only.
      }
      return next;
    });
  }, []);

  return { announcements, banner, dismiss };
}

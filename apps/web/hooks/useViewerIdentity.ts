/**
 * useViewerIdentity Hook
 * 
 * Universal viewer identity management for any game/stream type.
 * Handles localStorage persistence and unlock API calls.
 * 
 * Usage:
 * ```tsx
 * const viewer = useViewerIdentity({ gameId });
 * 
 * if (!viewer.isUnlocked) {
 *   return <ViewerUnlockForm onUnlock={viewer.unlock} />;
 * }
 * ```
 */

'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiRequest } from '@/lib/api-client';
import { getParticipationMessage } from '@/lib/error-messages';
import { isViewerTokenExpired, viewerTokenGameId, viewerTokenLapseAt } from '@/lib/viewer-token';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4301';
const STORAGE_KEY = 'fieldview_viewer_identity';

interface ViewerIdentity {
  email: string;
  firstName: string;
  lastName: string;
  viewerToken: string;
  gameId: string;
  viewerId?: string; // viewerIdentityId from API
  // Global auth fields (preserved for cross-stream auth)
  viewerIdentityId?: string;
  registeredAt?: string;
  /** When this device received the token (epoch ms, device clock). */
  tokenReceivedAt?: number;
}

interface UnlockData {
  email: string;
  firstName: string;
  lastName: string;
}

interface UseViewerIdentityProps {
  gameId: string | null;
  slug?: string; // For direct streams
}

export function useViewerIdentity({ gameId, slug }: UseViewerIdentityProps) {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null); // Add viewerId state
  const [tokenReceivedAt, setTokenReceivedAt] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load from localStorage on mount
  useEffect(() => {
    if (!gameId) return;

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const identity: ViewerIdentity = JSON.parse(saved);
        // A sign-in lasts a day. One that has run out is not a sign-in: the page then
        // signs the viewer in again (saved name or email) or asks for a name.
        if (
          identity.gameId === gameId &&
          identity.viewerToken &&
          !isViewerTokenExpired(identity.viewerToken, Date.now(), identity.tokenReceivedAt)
        ) {
          setTokenReceivedAt(identity.tokenReceivedAt ?? null);
          setToken(identity.viewerToken);
          setViewerId(identity.viewerId || null);
          setIsUnlocked(true);
        }
      }
    } catch (err) {
      console.error('Failed to load viewer identity:', err);
    }
  }, [gameId]);

  // A page left open past the sign-in's life: sign out here when it runs out,
  // so the page can sign the viewer in again instead of failing every request.
  useEffect(() => {
    const lapseAt = viewerTokenLapseAt(token, tokenReceivedAt);
    if (lapseAt === null) return;
    const lapse = () => {
      setToken(null);
      setViewerId(null);
      setIsUnlocked(false);
    };
    const wait = lapseAt - Date.now();
    if (wait <= 0) {
      lapse();
      return;
    }
    // setTimeout overflows past ~24.8 days; a sign-in is far shorter, but stay safe.
    const timer = setTimeout(lapse, Math.min(wait, 2_147_000_000));
    return () => clearTimeout(timer);
  }, [token, tokenReceivedAt]);

  // Reset when viewer logs out (same-tab sync with clearViewerAuth)
  useEffect(() => {
    const handleLogout = () => {
      setToken(null);
      setViewerId(null);
      setIsUnlocked(false);
    };
    window.addEventListener('fieldview_viewer_logout', handleLogout);
    return () => window.removeEventListener('fieldview_viewer_logout', handleLogout);
  }, []);

  /**
   * Imperatively set viewer identity from an external source (admin auto-login, anonymous token).
   * Persists to localStorage and updates React state — no page reload needed.
   */
  const setExternalIdentity = useCallback((data: {
    viewerToken: string;
    viewerId: string;
    displayName: string;
    gameId: string;
    email?: string;
  }) => {
    const identity: ViewerIdentity = {
      email: data.email || '',
      firstName: data.displayName,
      lastName: '',
      viewerToken: data.viewerToken,
      gameId: data.gameId,
      viewerId: data.viewerId,
      viewerIdentityId: data.viewerId,
      registeredAt: new Date().toISOString(),
      tokenReceivedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
    setTokenReceivedAt(identity.tokenReceivedAt ?? null);
    setToken(data.viewerToken);
    setViewerId(data.viewerId);
    setIsUnlocked(true);
  }, []);

  /**
   * The server refused the sign-in (401): forget the token, here and in storage, so the
   * page signs the viewer in again or asks for a name. The saved name and email stay.
   */
  const dropToken = useCallback(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const identity = JSON.parse(saved) as Partial<ViewerIdentity>;
        delete identity.viewerToken;
        delete identity.tokenReceivedAt;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
      }
    } catch {
      // Storage unavailable or unreadable: the state below is what matters.
    }
    setToken(null);
    setViewerId(null);
    setIsUnlocked(false);
  }, []);

  const unlock = useCallback(async (data: UnlockData): Promise<{ viewerId: string | null; viewerToken: string } | void> => {
    // Require either gameId or slug to proceed
    if (!gameId && !slug) {
      setError('No game or stream available');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      // Use direct stream endpoint if slug is provided, otherwise use game endpoint
      const endpoint = slug 
        ? `/api/public/direct/${slug}/viewer/unlock`
        : `/api/public/games/${gameId}/viewer/unlock`;
      
      const result = await apiRequest<{ viewerToken: string; viewer?: { id: string } }>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify(data),
        }
      );

      const viewerToken = result.viewerToken;
      const viewerIdFromApi = result.viewer?.id; // Extract viewerId from response

      if (!viewerToken) {
        throw new Error('No viewer token received');
      }

      // Preserve existing global auth fields from localStorage
      let existingGlobalFields: { viewerIdentityId?: string; registeredAt?: string } = {};
      try {
        const existing = localStorage.getItem(STORAGE_KEY);
        if (existing) {
          const parsed = JSON.parse(existing);
          existingGlobalFields = {
            viewerIdentityId: parsed.viewerIdentityId,
            registeredAt: parsed.registeredAt,
          };
        }
      } catch {
        // Ignore parse errors
      }

      // Save to localStorage - preserve global fields for cross-stream auth
      const identity: ViewerIdentity = {
        ...data,
        viewerToken,
        // The token's own game: on a page that had no chat yet, the page's id is a
        // placeholder until it is loaded again, and the sign-in must still match then.
        gameId: viewerTokenGameId(viewerToken) ?? gameId ?? '',
        viewerId: viewerIdFromApi, // Save viewerId
        // Preserve or set viewerIdentityId (for cross-stream auth)
        viewerIdentityId: viewerIdFromApi || existingGlobalFields.viewerIdentityId,
        registeredAt: existingGlobalFields.registeredAt || new Date().toISOString(),
        tokenReceivedAt: Date.now(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));

      setTokenReceivedAt(identity.tokenReceivedAt ?? null);
      setToken(viewerToken);
      setViewerId(viewerIdFromApi || null);
      setIsUnlocked(true);
      
      // Return the values for immediate use
      return { viewerId: viewerIdFromApi || null, viewerToken };
    } catch (err) {
      // The server says why it refused ("That name is kept for the coach. Pick another one.").
      const message = getParticipationMessage(err);
      setError(message);
      console.error('Unlock error:', err);
      // Re-throw to let the form handle it
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [gameId, slug]);

  return {
    isUnlocked,
    token,
    viewerId,
    isLoading,
    error,
    unlock,
    setExternalIdentity,
    dropToken,
  };
}

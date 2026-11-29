/**
 * Unlock the game page with the signed-in coach's token, before the admin panel opens.
 */

'use client';

import { useEffect, useRef, useState } from 'react';

import { apiRequest } from '@/lib/api-client';

export interface OwnerAdminUnlock {
  adminToken: string | null;
  canEditPayments: boolean;
  viewerInfo?: {
    viewerToken: string;
    viewerId: string;
    displayName: string;
    gameId: string;
  };
}

export function useOwnerAdminUnlock(authSlug: string | null): OwnerAdminUnlock {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [canEditPayments, setCanEditPayments] = useState(false);
  const [viewerInfo, setViewerInfo] = useState<OwnerAdminUnlock['viewerInfo']>();
  const attempted = useRef(false);

  useEffect(() => {
    if (!authSlug || attempted.current || typeof window === 'undefined') return;
    const ownerToken = globalThis.localStorage?.getItem('owner_token') ?? null;
    if (!ownerToken) return;
    attempted.current = true;

    void apiRequest<{
      token: string;
      viewerToken?: string;
      viewerId?: string;
      displayName?: string;
      gameId?: string;
      canEditPayments?: boolean;
    }>(`/api/direct/${encodeURIComponent(authSlug)}/unlock-admin`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({}),
    })
      .then((data) => {
        if (!data.token) return;
        setAdminToken(data.token);
        setCanEditPayments(data.canEditPayments === true);
        if (data.viewerToken && data.viewerId && data.displayName && data.gameId) {
          setViewerInfo({
            viewerToken: data.viewerToken,
            viewerId: data.viewerId,
            displayName: data.displayName,
            gameId: data.gameId,
          });
        }
      })
      .catch(() => {
        attempted.current = false;
      });
  }, [authSlug]);

  return { adminToken, canEditPayments, viewerInfo };
}

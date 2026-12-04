import type { GameEventPayload } from '@fieldview/data-model';

import { apiRequest } from '../api-client';
import { ACCESS_TOKEN_HEADER, accessTokenForSlug } from '../paywall-access';

/** The viewer token, plus the ticket on a paid game. */
function viewerHeaders(slug: string, viewerToken: string): Record<string, string> {
  const access = accessTokenForSlug(slug);
  return { Authorization: `Bearer ${viewerToken}`, ...(access ? { [ACCESS_TOKEN_HEADER]: access } : {}) };
}

export interface ReportGameEventBody {
  eventTypeId: string;
  team?: 'home' | 'away';
  clockSeconds?: number;
  jerseyNumber?: number;
  detail?: string;
  detailValue?: number;
  note?: string;
  filmTimeSeconds?: number;
}

export async function reportGameEvent(
  slug: string,
  viewerToken: string,
  body: ReportGameEventBody
): Promise<GameEventPayload> {
  return apiRequest<GameEventPayload>(
    `/api/direct/${encodeURIComponent(slug)}/events`,
    {
      method: 'POST',
      headers: viewerHeaders(slug, viewerToken),
      body: JSON.stringify(body),
    },
  );
}

export async function confirmGameEvent(
  slug: string,
  eventId: string,
  viewerToken: string
): Promise<GameEventPayload> {
  return apiRequest<GameEventPayload>(
    `/api/direct/${encodeURIComponent(slug)}/events/${eventId}/confirm`,
    {
      method: 'POST',
      headers: viewerHeaders(slug, viewerToken),
    },
  );
}

export async function resolveGameEvent(
  slug: string,
  eventId: string,
  action: 'confirm' | 'reject',
  adminToken?: string
): Promise<GameEventPayload> {
  return apiRequest<GameEventPayload>(
    `/api/direct/${encodeURIComponent(slug)}/events/${eventId}/resolve`,
    {
      method: 'POST',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
      body: JSON.stringify({ action }),
    },
  );
}

export async function subscribeScoreAlerts(
  slug: string,
  phoneE164: string,
  smsOptIn: boolean
): Promise<void> {
  await apiRequest<void>(`/api/direct/${encodeURIComponent(slug)}/score-alerts`, {
    method: 'POST',
    body: JSON.stringify({ phoneE164, smsOptIn }),
  });
}

/**
 * Who may chat and run the scoreboard on a direct stream.
 *
 * - The coach (stream admin JWT, or a viewer token issued at admin unlock) may do anything.
 * - Everyone else needs the coach's switch for that action, a signed viewer token for this
 *   stream, and, on a paywalled stream, proof of payment (the entitlement token header).
 *   A viewer token alone proves nothing about payment: /viewer/unlock accepts any email.
 * - Guests without a viewer token may change the score only when the coach allows
 *   anonymous score edits (and must still have paid on a paywalled stream).
 */

import type { DirectStream, DirectStreamEvent } from '@prisma/client';

import { verifyAdminJwt } from './admin-jwt';
import { parseDirectKey } from './direct-slug';
import { ForbiddenError, UnauthorizedError } from './errors';
import { checkStreamAccess, streamAccessCredentials } from './stream-entitlement';
import { verifyViewerToken, type ViewerTokenClaims } from './viewer-jwt';

export type CrowdAction = 'chat' | 'score' | 'teamName' | 'period' | 'clock' | 'report';

/** Prisma `select` for the stream fields the gate reads. */
export const STREAM_GATE_SELECT = {
  id: true,
  slug: true,
  paywallEnabled: true,
  chatEnabled: true,
  allowViewerScoreEdit: true,
  allowViewerNameEdit: true,
  allowAnonymousScoreEdit: true,
  allowViewerReporting: true,
} as const;

export interface Participant {
  kind: 'coach' | 'viewer' | 'guest';
  /** Shown in chat and the scoreboard history. */
  displayName: string;
  viewerId: string | null;
}

export interface ParticipantContext {
  parentSlug: string;
  stream: Pick<
    DirectStream,
    | 'id'
    | 'slug'
    | 'paywallEnabled'
    | 'chatEnabled'
    | 'allowViewerScoreEdit'
    | 'allowViewerNameEdit'
    | 'allowAnonymousScoreEdit'
  > & { allowViewerReporting?: boolean };
  event?: Pick<DirectStreamEvent, 'id' | 'chatEnabled' | 'paywallEnabled' | 'allowViewerScoreEdit' | 'allowViewerNameEdit'> | null;
}

type RequestLike = {
  headers: Record<string, string | string[] | undefined>;
  query?: unknown;
};

export const COACH_NAME = 'Coach';

const OFF_MESSAGE: Record<CrowdAction, string> = {
  chat: 'Chat is turned off for this game.',
  score: 'The coach has not turned on crowd scoring.',
  period: 'The coach has not turned on crowd scoring.',
  clock: 'The coach has not turned on crowd scoring.',
  teamName: 'The coach has not turned on team name edits.',
  report: 'The coach has not turned on crowd reporting.',
};

export function bearerToken(req: RequestLike): string | null {
  const auth = req.headers.authorization;
  const value = Array.isArray(auth) ? auth[0] : auth;
  return value?.startsWith('Bearer ') ? value.slice(7).trim() || null : null;
}

/** True when the token is this stream's admin JWT. */
export function isStreamAdminToken(token: string | null | undefined, parentSlug: string): boolean {
  if (!token) return false;
  const admin = verifyAdminJwt(token);
  return !!admin && admin.slug.toLowerCase() === parentSlug.toLowerCase();
}

/** The coach's switch for this action, with event overrides (null on the event = inherit). */
export function crowdAllows(ctx: ParticipantContext, action: CrowdAction): boolean {
  const { stream, event } = ctx;
  if (action === 'chat') return event?.chatEnabled ?? stream.chatEnabled;
  if (action === 'teamName') return event?.allowViewerNameEdit ?? stream.allowViewerNameEdit;
  if (action === 'report') return stream.allowViewerReporting === true;
  return event?.allowViewerScoreEdit ?? stream.allowViewerScoreEdit;
}

/** A game decides for itself; where it says nothing it follows the team page. */
export function isPaywalled(ctx: ParticipantContext): boolean {
  return ctx.event?.paywallEnabled ?? ctx.stream.paywallEnabled;
}

/** A signed viewer token for this stream, or null. Throws on a token that is forged, expired or for another stream. */
export function viewerClaimsFor(token: string | null | undefined, parentSlug: string): ViewerTokenClaims | null {
  if (!token) return null;
  let claims: ViewerTokenClaims;
  try {
    claims = verifyViewerToken(token);
  } catch {
    throw new UnauthorizedError('Your sign-in expired. Enter your name again to take part.');
  }
  if (!claims.viewerId || !claims.slug || parseDirectKey(claims.slug).parentSlug !== parentSlug.toLowerCase()) {
    throw new UnauthorizedError('Your sign-in is for a different game.');
  }
  return claims;
}

/** Throws 403 unless the caller has paid for a paywalled stream. */
export async function requirePaidAccess(
  req: RequestLike,
  ctx: ParticipantContext,
  accessToken?: string | null,
): Promise<void> {
  if (!isPaywalled(ctx)) return;
  const decision = await checkStreamAccess(
    ctx.stream,
    {
      accessToken: accessToken ?? streamAccessCredentials(req).accessToken,
      adminToken: null,
    },
    ctx.event ?? null,
  );
  if (!decision.granted) {
    throw new ForbiddenError('Buy a ticket for this game to take part.', { reason: 'payment_required' });
  }
}

export interface AuthorizeOptions {
  /** A viewer token sent in the body or query instead of the Authorization header. */
  viewerToken?: string | null;
  /** An entitlement token sent in the query (EventSource cannot set headers). */
  accessToken?: string | null;
}

export async function authorizeParticipant(
  req: RequestLike,
  ctx: ParticipantContext,
  action: CrowdAction,
  options: AuthorizeOptions = {},
): Promise<Participant> {
  const bearer = bearerToken(req);
  if (isStreamAdminToken(bearer, ctx.parentSlug)) {
    return { kind: 'coach', displayName: COACH_NAME, viewerId: null };
  }

  const claims = viewerClaimsFor(options.viewerToken ?? bearer, ctx.parentSlug);
  if (claims?.coach) {
    return { kind: 'coach', displayName: COACH_NAME, viewerId: claims.viewerId };
  }

  if (!crowdAllows(ctx, action)) {
    throw new ForbiddenError(OFF_MESSAGE[action]);
  }

  const guestAllowed = action === 'score' && ctx.stream.allowAnonymousScoreEdit;
  if (!claims && !guestAllowed) {
    throw new UnauthorizedError('Enter your name to take part.');
  }

  await requirePaidAccess(req, ctx, options.accessToken);

  return claims
    ? { kind: 'viewer', displayName: claims.displayName || 'Viewer', viewerId: claims.viewerId }
    : { kind: 'guest', displayName: 'Guest', viewerId: null };
}

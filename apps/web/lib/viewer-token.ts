/**
 * Reading a viewer token (the day-long sign-in a team or game page gets when a viewer
 * registers or types a name). Nothing here verifies the token: the server does that.
 * The page only needs to know which game it is for and when to stop using it.
 */

function tokenClaims(token: string | null | undefined): Record<string, unknown> | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims: unknown = JSON.parse(json);
    return claims && typeof claims === 'object' ? (claims as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * When a viewer token stops working (epoch ms), read from the token without verifying it.
 * Null when the token carries no expiry or can't be read.
 */
export function viewerTokenExpiry(token: string | null | undefined): number | null {
  const exp = tokenClaims(token)?.exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

/** The Game row a viewer token is for (the id the chat routes check it against). */
export function viewerTokenGameId(token: string | null | undefined): string | null {
  const gameId = tokenClaims(token)?.gameId;
  return typeof gameId === 'string' && gameId ? gameId : null;
}

/** A token is treated as run out a minute early, so a request never leaves with a dying one. */
const EXPIRY_MARGIN_MS = 60_000;

/**
 * The margin for a token that lives `lifeMs`: the minute, but never more than half its life.
 * A token shorter than the margin would otherwise count as run out the moment it arrives;
 * the page would sign in again at once, be given the same, and never stop asking.
 */
function expiryMargin(lifeMs: number | null): number {
  return lifeMs !== null && lifeMs > 0 ? Math.min(EXPIRY_MARGIN_MS, lifeMs / 2) : EXPIRY_MARGIN_MS;
}

/**
 * When this device should stop using the token (epoch ms, device clock), or null if unknown.
 *
 * Counted from the moment the device received it, by the token's own length of life, so a
 * phone whose clock is wrong is not told that a brand-new sign-in has already run out.
 * Without a receipt time (a sign-in saved by an older version) the token's expiry is
 * compared with the device clock.
 */
export function viewerTokenLapseAt(token: string | null | undefined, receivedAt?: number | null): number | null {
  const claims = tokenClaims(token);
  const exp = claims?.exp;
  if (typeof exp !== 'number') return null;
  const iat = claims?.iat;
  const lifeMs = typeof iat === 'number' && exp > iat ? (exp - iat) * 1000 : null;
  const margin = expiryMargin(lifeMs);
  if (typeof receivedAt === 'number' && lifeMs !== null) {
    return receivedAt + lifeMs - margin;
  }
  return exp * 1000 - margin;
}

/** True when the server would refuse this token as expired. */
export function isViewerTokenExpired(
  token: string | null | undefined,
  now: number = Date.now(),
  receivedAt?: number | null,
): boolean {
  const lapseAt = viewerTokenLapseAt(token, receivedAt);
  return lapseAt !== null && lapseAt <= now;
}

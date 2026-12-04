/**
 * Admin session utilities
 *
 * Stores the signed admin session (a JWT from POST /api/admin/login) client-side.
 * The API verifies the signature; here we only drop a token that can't work
 * (an old unsigned session, or one past its expiry) so pages send the admin
 * back to the login screen instead of failing every request.
 */

const ADMIN_SESSION_TOKEN_KEY = 'fieldview.admin.sessionToken';

function expiresAtMs(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as { exp?: unknown };
    return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
  } catch {
    return null;
  }
}

function usable(token: string): boolean {
  const exp = expiresAtMs(token);
  return exp !== null && exp > Date.now();
}

export function getAdminSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  const token = window.localStorage.getItem(ADMIN_SESSION_TOKEN_KEY);
  if (!token) return null;
  if (!usable(token)) {
    window.localStorage.removeItem(ADMIN_SESSION_TOKEN_KEY);
    return null;
  }
  return token;
}

export function setAdminSessionToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ADMIN_SESSION_TOKEN_KEY, token);
}

export function clearAdminSessionToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ADMIN_SESSION_TOKEN_KEY);
}

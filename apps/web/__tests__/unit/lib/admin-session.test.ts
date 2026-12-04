import { describe, it, expect, beforeEach, vi } from 'vitest';

import { clearAdminSessionToken, getAdminSessionToken, setAdminSessionToken } from '@/lib/admin-session';

function b64url(obj: object): string {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

/** Shape of a signed session from the API; the browser never checks the signature, only expiry. */
function sessionJwt(expSecondsFromNow: number): string {
  const exp = Math.floor(Date.now() / 1000) + expSecondsFromNow;
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'admin-1', typ: 'admin_session', exp })}.sig`;
}

describe('admin-session', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
  });

  it('stores and retrieves a signed session token', () => {
    const token = sessionJwt(3600);
    expect(getAdminSessionToken()).toBeNull();
    setAdminSessionToken(token);
    expect(getAdminSessionToken()).toBe(token);
    clearAdminSessionToken();
    expect(getAdminSessionToken()).toBeNull();
  });

  it('drops an old unsigned session so the admin is sent to log in again', () => {
    store.set('fieldview.admin.sessionToken', 'admin_session_admin-1_1700000000000');
    expect(getAdminSessionToken()).toBeNull();
    expect(store.has('fieldview.admin.sessionToken')).toBe(false);
  });

  it('drops an expired session', () => {
    store.set('fieldview.admin.sessionToken', sessionJwt(-60));
    expect(getAdminSessionToken()).toBeNull();
    expect(store.has('fieldview.admin.sessionToken')).toBe(false);
  });
});

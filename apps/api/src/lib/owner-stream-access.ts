/**
 * Who may open a team page's admin panel with an owner-portal login, and who may change what
 * viewers pay from there.
 *
 * - Any active login on the page's account opens the panel (Owners and Managers).
 * - Only an Owner may change the price or the paywall. This is checked again on every save that
 *   changes them, so a login removed or made a Manager after opening the panel loses that right
 *   at once, not when the panel's token expires.
 */

import { AppError } from './errors';
import { findOwnerLogin } from './owner-login';
import { levelOfRole, type OwnerLevel } from './owner-roles';

export interface OwnerStreamLogin {
  email: string;
  level: OwnerLevel;
}

/** The login behind this email, if it is active, on the page's account, and has a known role. */
export async function ownerLoginForStream(
  email: string | null | undefined,
  streamOwnerAccountId: string
): Promise<OwnerStreamLogin | null> {
  if (!email) return null;
  const login = await findOwnerLogin(email);
  if (!login || login.status !== 'active' || login.ownerAccountId !== streamOwnerAccountId) {
    return null;
  }
  const level = levelOfRole(login.role);
  return level ? { email, level } : null;
}

/** Throws 403 unless the admin token belongs to a login that is an Owner on this account right now. */
export async function assertOwnerMayChangePayments(
  admin: { via?: string; ownerEmail?: string } | undefined,
  streamOwnerAccountId: string
): Promise<void> {
  const viaLogin = admin?.via === 'owner' || admin?.via === 'manager';
  if (admin?.via === 'owner' && admin.ownerEmail) {
    const login = await ownerLoginForStream(admin.ownerEmail, streamOwnerAccountId);
    if (login?.level === 'owner') return;
  }
  throw new AppError(
    'OWNER_LOGIN_REQUIRED',
    viaLogin
      ? 'Only an owner of this account can change the price or the paywall.'
      : 'Sign in to the owner portal to change the price or the paywall.',
    403
  );
}

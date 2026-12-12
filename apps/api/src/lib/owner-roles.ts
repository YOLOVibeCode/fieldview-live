/**
 * Who on an account may do what.
 *
 * Two levels, whatever the account type:
 * - Owner: everything, including payouts, prices and adding or removing people.
 * - Manager: games, stream links and the scoreboard.
 *
 * `OwnerUser.role` stores one of four strings; individual accounts use the owner_* pair and
 * associations use the association_* pair. A team page must always keep one Owner.
 */

export type OwnerLevel = 'owner' | 'manager';

const OWNER_ROLES: readonly string[] = ['owner_admin', 'association_admin'];
const MANAGER_ROLES: readonly string[] = ['owner_manager', 'association_operator'];

export function isOwnerLevel(role: string | null | undefined): boolean {
  return role != null && OWNER_ROLES.includes(role);
}

export function levelOfRole(role: string | null | undefined): OwnerLevel | null {
  if (role == null) return null;
  if (OWNER_ROLES.includes(role)) return 'owner';
  if (MANAGER_ROLES.includes(role)) return 'manager';
  return null;
}

/** The stored role for a level on this kind of account ('owner' accounts are the individual plan). */
export function roleForLevel(accountType: string, level: OwnerLevel): string {
  const association = accountType === 'association';
  if (level === 'owner') return association ? 'association_admin' : 'owner_admin';
  return association ? 'association_operator' : 'owner_manager';
}

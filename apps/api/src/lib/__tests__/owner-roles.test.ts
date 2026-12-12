import { describe, expect, it } from 'vitest';

import { isOwnerLevel, levelOfRole, roleForLevel } from '../owner-roles';

describe('owner roles', () => {
  it('counts owner_admin and association_admin as Owners', () => {
    expect(isOwnerLevel('owner_admin')).toBe(true);
    expect(isOwnerLevel('association_admin')).toBe(true);
  });

  it('counts managers, operators, unknown roles and nothing as not Owners', () => {
    expect(isOwnerLevel('owner_manager')).toBe(false);
    expect(isOwnerLevel('association_operator')).toBe(false);
    expect(isOwnerLevel('something_else')).toBe(false);
    expect(isOwnerLevel(undefined)).toBe(false);
    expect(isOwnerLevel(null)).toBe(false);
  });

  it('names the level of a stored role', () => {
    expect(levelOfRole('owner_admin')).toBe('owner');
    expect(levelOfRole('association_admin')).toBe('owner');
    expect(levelOfRole('owner_manager')).toBe('manager');
    expect(levelOfRole('association_operator')).toBe('manager');
    expect(levelOfRole('nope')).toBeNull();
  });

  it('picks the stored role for a level by account type', () => {
    expect(roleForLevel('owner', 'owner')).toBe('owner_admin');
    expect(roleForLevel('owner', 'manager')).toBe('owner_manager');
    expect(roleForLevel('association', 'owner')).toBe('association_admin');
    expect(roleForLevel('association', 'manager')).toBe('association_operator');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findOwnerLogin } from '../owner-login';
import { assertOwnerMayChangePayments, ownerLoginForStream } from '../owner-stream-access';

vi.mock('../owner-login', () => ({ findOwnerLogin: vi.fn() }));

const lookup = vi.mocked(findOwnerLogin);

function login(over: Partial<{ role: string; status: string; ownerAccountId: string }> = {}) {
  return { id: 'u-1', ownerAccountId: 'acct-1', role: 'owner_admin', status: 'active', ...over };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ownerLoginForStream', () => {
  it('gives an active Owner on the page account the owner level', async () => {
    lookup.mockResolvedValue(login());
    await expect(ownerLoginForStream('a@x.com', 'acct-1')).resolves.toEqual({ email: 'a@x.com', level: 'owner' });
  });

  it('gives an active Manager the manager level', async () => {
    lookup.mockResolvedValue(login({ role: 'owner_manager' }));
    await expect(ownerLoginForStream('m@x.com', 'acct-1')).resolves.toEqual({ email: 'm@x.com', level: 'manager' });
  });

  it('refuses a disabled login', async () => {
    lookup.mockResolvedValue(login({ status: 'disabled' }));
    await expect(ownerLoginForStream('a@x.com', 'acct-1')).resolves.toBeNull();
  });

  it('refuses a login on another account', async () => {
    lookup.mockResolvedValue(login({ ownerAccountId: 'acct-2' }));
    await expect(ownerLoginForStream('a@x.com', 'acct-1')).resolves.toBeNull();
  });

  it('refuses an unknown role, a missing login and a missing email', async () => {
    lookup.mockResolvedValue(login({ role: 'something_else' }));
    await expect(ownerLoginForStream('a@x.com', 'acct-1')).resolves.toBeNull();
    lookup.mockResolvedValue(null);
    await expect(ownerLoginForStream('a@x.com', 'acct-1')).resolves.toBeNull();
    await expect(ownerLoginForStream(undefined, 'acct-1')).resolves.toBeNull();
  });
});

describe('assertOwnerMayChangePayments', () => {
  it('lets an Owner who is still an active Owner through', async () => {
    lookup.mockResolvedValue(login());
    await expect(
      assertOwnerMayChangePayments({ via: 'owner', ownerEmail: 'a@x.com' }, 'acct-1')
    ).resolves.toBeUndefined();
  });

  it('refuses a Manager', async () => {
    await expect(assertOwnerMayChangePayments({ via: 'manager', ownerEmail: 'm@x.com' }, 'acct-1')).rejects.toMatchObject({
      statusCode: 403,
      code: 'OWNER_LOGIN_REQUIRED',
      message: expect.stringContaining('Only an owner') as unknown,
    });
  });

  it('refuses an Owner who has since been made a Manager', async () => {
    lookup.mockResolvedValue(login({ role: 'owner_manager' }));
    await expect(
      assertOwnerMayChangePayments({ via: 'owner', ownerEmail: 'a@x.com' }, 'acct-1')
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('refuses an Owner whose login has since been removed', async () => {
    lookup.mockResolvedValue(login({ status: 'disabled' }));
    await expect(
      assertOwnerMayChangePayments({ via: 'owner', ownerEmail: 'a@x.com' }, 'acct-1')
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('refuses an owner token that does not say which login it was issued to', async () => {
    await expect(assertOwnerMayChangePayments({ via: 'owner' }, 'acct-1')).rejects.toMatchObject({ statusCode: 403 });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('refuses the page password and a token that says nothing', async () => {
    await expect(assertOwnerMayChangePayments({ via: 'password' }, 'acct-1')).rejects.toMatchObject({
      code: 'OWNER_LOGIN_REQUIRED',
      message: expect.stringContaining('Sign in to the owner portal') as unknown,
    });
    await expect(assertOwnerMayChangePayments(undefined, 'acct-1')).rejects.toMatchObject({ statusCode: 403 });
  });
});

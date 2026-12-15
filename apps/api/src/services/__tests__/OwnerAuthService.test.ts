/**
 * Coach sign-in: only an active login gets a token. A removed co-owner, or one who was invited
 * and has not set a password yet, is told the same thing as a wrong password.
 */
import type { OwnerAccount, OwnerUser } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UnauthorizedError } from '../../lib/errors';
import { verifyToken } from '../../lib/jwt';
import type { IOwnerAccountWriter, IOwnerUserReader, IOwnerUserWriter } from '../../repositories/IOwnerAccountRepository';
import { OwnerAuthService } from '../OwnerAuthService';

vi.mock('../../lib/password', () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn((password: string) => Promise.resolve(password === 'right-password')),
}));

const account = { id: 'account-1', name: 'TCHS Boosters' } as OwnerAccount;

function userWith(status: string): OwnerUser & { ownerAccount: OwnerAccount } {
  return {
    id: 'user-1',
    ownerAccountId: 'account-1',
    email: 'coach@example.com',
    passwordHash: 'hash',
    role: 'owner_admin',
    status,
    ownerAccount: account,
  } as OwnerUser & { ownerAccount: OwnerAccount };
}

let found: (OwnerUser & { ownerAccount: OwnerAccount }) | null;
let service: OwnerAuthService;

beforeEach(() => {
  found = userWith('active');
  const reader: IOwnerUserReader = {
    findByEmail: () => Promise.resolve(found),
    findByOwnerAccountId: () => Promise.resolve([]),
  };
  service = new OwnerAuthService({} as IOwnerAccountWriter, reader, {} as IOwnerUserWriter);
});

describe('login', () => {
  it('gives an active login a token for its account and email', async () => {
    const { token } = await service.login({ email: 'coach@example.com', password: 'right-password' });

    expect(verifyToken(token.token)).toMatchObject({ ownerAccountId: 'account-1', email: 'coach@example.com' });
  });

  it.each([['disabled'], ['invited']])('refuses a %s login even with the right password', async (status) => {
    found = userWith(status);

    await expect(service.login({ email: 'coach@example.com', password: 'right-password' })).rejects.toThrow(
      new UnauthorizedError('Invalid email or password'),
    );
  });

  it('refuses a wrong password with the same message', async () => {
    await expect(service.login({ email: 'coach@example.com', password: 'wrong' })).rejects.toThrow(
      'Invalid email or password',
    );
  });
});

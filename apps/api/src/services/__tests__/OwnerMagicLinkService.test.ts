/**
 * Owner magic-link: hashed single-use tokens, same answer for every email,
 * no sign-in unless the user and account are active.
 */
/* eslint-disable @typescript-eslint/unbound-method -- vitest mocks are plain functions */
import crypto from 'crypto';

import type { OwnerAccount } from '@prisma/client';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { MAGIC_LINK_GENERIC_MESSAGE } from '@fieldview/data-model';

import { authEmailService } from '../../lib/authEmailService';
import { UnauthorizedError } from '../../lib/errors';
import { generateToken } from '../../lib/jwt';
import type { IOwnerLoginTokenRepository } from '../../repositories/IOwnerLoginTokenRepository';
import { OwnerMagicLinkService } from '../OwnerMagicLinkService';

vi.mock('../../lib/authEmailService', () => ({
  authEmailService: { sendOwnerSignInLinkEmail: vi.fn(() => Promise.resolve()) },
}));

vi.mock('../../lib/jwt', () => ({
  generateToken: vi.fn(() => 'jwt-owner'),
}));

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

const ACCOUNT: OwnerAccount = {
  id: 'acct-1',
  name: 'TCHS',
  type: 'individual',
  status: 'active',
  contactEmail: 'coach@example.com',
  createdAt: new Date(),
  updatedAt: new Date(),
} as OwnerAccount;

type RepoMock = { [K in keyof IOwnerLoginTokenRepository]: Mock };

let repo: RepoMock;
let ownerFindUnique: Mock;
let ownerUpdate: Mock;
let service: OwnerMagicLinkService;

beforeEach(() => {
  vi.clearAllMocks();
  repo = {
    countRecentByEmail: vi.fn().mockResolvedValue(0),
    create: vi
      .fn()
      .mockImplementation((input: Record<string, unknown>) => Promise.resolve({ id: 'tok-1', ...input })),
    consumeIfValid: vi.fn(),
  };
  ownerFindUnique = vi.fn().mockResolvedValue({
    id: 'user-1',
    email: 'coach@example.com',
    status: 'active',
    ownerAccountId: 'acct-1',
    ownerAccount: ACCOUNT,
  });
  ownerUpdate = vi.fn().mockResolvedValue({ id: 'user-1' });
  const prisma = {
    ownerUser: { findUnique: ownerFindUnique, update: ownerUpdate },
  };
  service = new OwnerMagicLinkService(repo as unknown as IOwnerLoginTokenRepository, prisma as never);
});

describe('request', () => {
  it('stores only a hash of a fresh token, valid for 15 minutes, and emails the token itself', async () => {
    const before = Date.now();

    const result = await service.request({ email: 'coach@example.com' });

    expect(result).toEqual({ success: true, message: MAGIC_LINK_GENERIC_MESSAGE });
    expect(repo.create).toHaveBeenCalledTimes(1);
    const stored = ((repo.create.mock.calls as unknown[][])[0]?.[0] ?? {}) as {
      tokenHash: string;
      expiresAt: Date;
      ownerUserId: string;
      email: string;
    };
    const sendMock = vi.mocked(authEmailService.sendOwnerSignInLinkEmail);
    expect(sendMock).toHaveBeenCalledTimes(1);
    const sent = sendMock.mock.calls[0]?.[0];
    expect(sent?.to).toBe('coach@example.com');
    expect(sent?.token).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.tokenHash).toBe(sha256(sent?.token ?? ''));
    expect(stored.tokenHash).not.toBe(sent?.token);
    expect(stored.ownerUserId).toBe('user-1');
    expect(stored.email).toBe('coach@example.com');
    const minutes = (stored.expiresAt.getTime() - before) / 60000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15.1);
  });

  it('gives the same answer for an email with no account, and sends nothing', async () => {
    ownerFindUnique.mockResolvedValue(null);

    const result = await service.request({ email: 'nobody@example.com' });

    expect(result).toEqual({ success: true, message: MAGIC_LINK_GENERIC_MESSAGE });
    expect(repo.create).not.toHaveBeenCalled();
    expect(vi.mocked(authEmailService.sendOwnerSignInLinkEmail)).not.toHaveBeenCalled();
  });

  it('gives the same answer after three requests in an hour, and sends nothing more', async () => {
    repo.countRecentByEmail.mockResolvedValue(3);

    const result = await service.request({ email: 'coach@example.com' });

    expect(result).toEqual({ success: true, message: MAGIC_LINK_GENERIC_MESSAGE });
    expect(repo.create).not.toHaveBeenCalled();
    expect(vi.mocked(authEmailService.sendOwnerSignInLinkEmail)).not.toHaveBeenCalled();
  });

  it('does not email an inactive user', async () => {
    ownerFindUnique.mockResolvedValue({
      id: 'user-1',
      status: 'suspended',
      ownerAccount: ACCOUNT,
    });

    const result = await service.request({ email: 'coach@example.com' });

    expect(result).toEqual({ success: true, message: MAGIC_LINK_GENERIC_MESSAGE });
    expect(repo.create).not.toHaveBeenCalled();
    expect(vi.mocked(authEmailService.sendOwnerSignInLinkEmail)).not.toHaveBeenCalled();
  });
});

describe('consume', () => {
  it('signs in once with the same shape as password login', async () => {
    repo.consumeIfValid.mockResolvedValue({
      id: 'tok-1',
      tokenHash: 'hash',
      ownerUserId: 'user-1',
      email: 'coach@example.com',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
      createdAt: new Date(),
    });

    const result = await service.consume('raw-token');

    expect(repo.consumeIfValid).toHaveBeenCalledWith(sha256('raw-token'));
    expect(ownerUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'user-1' }, data: expect.objectContaining({ lastLoginAt: expect.any(Date) }) })
    );
    expect(generateToken).toHaveBeenCalledWith({ ownerAccountId: 'acct-1', email: 'coach@example.com' });
    expect(result.account.id).toBe('acct-1');
    expect(result.token.token).toBe('jwt-owner');
    expect(result.token.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects a second consume of the same token', async () => {
    repo.consumeIfValid.mockResolvedValue(null);

    await expect(service.consume('raw-token')).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('rejects when the user is inactive after the token is spent', async () => {
    repo.consumeIfValid.mockResolvedValue({
      id: 'tok-1',
      tokenHash: 'hash',
      ownerUserId: 'user-1',
      email: 'coach@example.com',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
      createdAt: new Date(),
    });
    ownerFindUnique.mockResolvedValue({
      id: 'user-1',
      email: 'coach@example.com',
      status: 'suspended',
      ownerAccountId: 'acct-1',
      ownerAccount: ACCOUNT,
    });

    await expect(service.consume('raw-token')).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('rejects when the owner account is not active', async () => {
    repo.consumeIfValid.mockResolvedValue({
      id: 'tok-1',
      tokenHash: 'hash',
      ownerUserId: 'user-1',
      email: 'coach@example.com',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
      createdAt: new Date(),
    });
    ownerFindUnique.mockResolvedValue({
      id: 'user-1',
      email: 'coach@example.com',
      status: 'active',
      ownerAccountId: 'acct-1',
      ownerAccount: { ...ACCOUNT, status: 'suspended' },
    });

    await expect(service.consume('raw-token')).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

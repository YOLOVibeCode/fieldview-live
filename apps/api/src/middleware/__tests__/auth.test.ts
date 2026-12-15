import type { Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ForbiddenError, UnauthorizedError } from '../../lib/errors';
import { generateToken } from '../../lib/jwt';
import { findOwnerLogin } from '../../lib/owner-login';
import { forbidManagerMoneyFields, requireOwnerAuth, requireOwnerLevel, type AuthRequest } from '../auth';

vi.mock('../../lib/owner-login', () => ({ findOwnerLogin: vi.fn() }));

const findUnique = vi.mocked(findOwnerLogin);

function requestWith(authorization?: string): AuthRequest {
  return { headers: authorization ? { authorization } : {} } as AuthRequest;
}

/** Runs the middleware and waits for it to call next. */
function run(req: AuthRequest): Promise<unknown[]> {
  return new Promise((resolve) => {
    requireOwnerAuth(req, {} as Response, (...args: unknown[]) => resolve(args));
  });
}

const login = (over: Record<string, unknown> = {}) => ({
  id: 'user-1',
  ownerAccountId: 'account-1',
  role: 'owner_admin',
  status: 'active',
  ...over,
});

beforeEach(() => {
  findUnique.mockReset();
});

describe('requireOwnerAuth', () => {
  it('puts the account, the login email, the login id and its role on the request', async () => {
    findUnique.mockResolvedValue(login({ role: 'owner_manager' }));
    const token = generateToken({ ownerAccountId: 'account-1', email: 'coach@example.com' });
    const req = requestWith(`Bearer ${token}`);

    const args = await run(req);

    expect(args).toEqual([]);
    expect(findUnique).toHaveBeenCalledWith('coach@example.com');
    expect(req.ownerAccountId).toBe('account-1');
    expect(req.ownerEmail).toBe('coach@example.com');
    expect(req.ownerUserId).toBe('user-1');
    expect(req.ownerRole).toBe('owner_manager');
  });

  it('refuses a request with no token', async () => {
    const req = requestWith();

    const [error] = await run(req);

    expect(error).toBeInstanceOf(UnauthorizedError);
    expect(findUnique).not.toHaveBeenCalled();
    expect(req.ownerAccountId).toBeUndefined();
  });

  it('refuses a token that is not valid', async () => {
    const req = requestWith('Bearer not-a-real-token');

    const [error] = await run(req);

    expect(error).toBeInstanceOf(UnauthorizedError);
    expect(req.ownerEmail).toBeUndefined();
  });

  it.each([['disabled'], ['invited']])('refuses a valid token once the login is %s', async (status) => {
    findUnique.mockResolvedValue(login({ status }));
    const token = generateToken({ ownerAccountId: 'account-1', email: 'coach@example.com' });
    const req = requestWith(`Bearer ${token}`);

    const [error] = await run(req);

    expect(error).toBeInstanceOf(UnauthorizedError);
    expect(req.ownerAccountId).toBeUndefined();
  });

  it('refuses a valid token whose login no longer exists', async () => {
    findUnique.mockResolvedValue(null);
    const token = generateToken({ ownerAccountId: 'account-1', email: 'gone@example.com' });

    const [error] = await run(requestWith(`Bearer ${token}`));

    expect(error).toBeInstanceOf(UnauthorizedError);
  });

  it('refuses a token for an account the login no longer belongs to', async () => {
    findUnique.mockResolvedValue(login({ ownerAccountId: 'account-2' }));
    const token = generateToken({ ownerAccountId: 'account-1', email: 'coach@example.com' });

    const [error] = await run(requestWith(`Bearer ${token}`));

    expect(error).toBeInstanceOf(UnauthorizedError);
  });

  it('passes a database failure on instead of letting the request through', async () => {
    findUnique.mockRejectedValue(new Error('db down'));
    const token = generateToken({ ownerAccountId: 'account-1', email: 'coach@example.com' });

    const [error] = await run(requestWith(`Bearer ${token}`));

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('db down');
  });
});

describe('requireOwnerLevel', () => {
  function check(role: string | undefined): unknown[] {
    const calls: unknown[][] = [];
    requireOwnerLevel({ ownerRole: role } as AuthRequest, {} as Response, (...args: unknown[]) => calls.push(args));
    return calls[0] ?? [];
  }

  it.each([['owner_admin'], ['association_admin']])('lets %s through', (role) => {
    expect(check(role)).toEqual([]);
  });

  it.each([['owner_manager'], ['association_operator'], [undefined]])('refuses %s with 403', (role) => {
    const [error] = check(role);
    expect(error).toBeInstanceOf(ForbiddenError);
  });
});

describe('forbidManagerMoneyFields', () => {
  function check(role: string | undefined, body: unknown): unknown[] {
    const calls: unknown[][] = [];
    forbidManagerMoneyFields({ ownerRole: role, body } as AuthRequest, {} as Response, (...args: unknown[]) => calls.push(args));
    return calls[0] ?? [];
  }

  it.each([['paywallEnabled', true], ['priceInCents', 500], ['paywallMessage', 'hi'], ['allowSavePayment', true], ['priceCents', 500], ['accessMode', 'pay_per_view']])(
    'refuses a manager who sends %s',
    (field, value) => {
      const [error] = check('owner_manager', { title: 'Varsity', [field]: value });
      expect(error).toBeInstanceOf(ForbiddenError);
    },
  );

  it('lets a manager change everything else', () => {
    expect(check('owner_manager', { title: 'Varsity', scheduledStartAt: '2026-12-12T00:00:00Z', chatEnabled: true })).toEqual([]);
  });

  it('lets a manager send a body with no money fields, or no body', () => {
    expect(check('association_operator', {})).toEqual([]);
    expect(check('association_operator', undefined)).toEqual([]);
  });

  it('ignores a money field the page left undefined', () => {
    expect(check('owner_manager', { title: 'Varsity', priceInCents: undefined })).toEqual([]);
  });

  it.each([['owner_admin'], ['association_admin']])('lets %s change prices', (role) => {
    expect(check(role, { paywallEnabled: true, priceInCents: 500 })).toEqual([]);
  });

  it('refuses a login with no known role, since it cannot be shown to be an owner', () => {
    const [error] = check(undefined, { priceInCents: 500 });
    expect(error).toBeInstanceOf(ForbiddenError);
  });
});

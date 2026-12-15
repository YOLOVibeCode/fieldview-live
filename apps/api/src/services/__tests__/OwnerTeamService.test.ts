/**
 * Co-owners on one account: Owners and Managers. An account always keeps at least one active Owner,
 * and an invited person only becomes a login once they set a password.
 */
/* eslint-disable @typescript-eslint/unbound-method -- vitest mocks are plain functions */
import crypto from 'crypto';

import type { PrismaClient } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthEmailService } from '../../lib/authEmailService';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import type { IPasswordResetTokenRepository } from '../../repositories/IPasswordResetTokenRepository';
import { OwnerTeamService } from '../OwnerTeamService';

vi.mock('../../lib/password', () => ({
  hashPassword: vi.fn((pw: string) => Promise.resolve(`hashed:${pw.length}`)),
}));

interface Row {
  id: string;
  ownerAccountId: string;
  email: string;
  passwordHash: string;
  role: string;
  status: string;
  createdAt: Date;
  lastLoginAt: Date | null;
}

const NOW = new Date('2026-12-12T15:00:00.000Z');
const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

let rows: Row[];
let accounts: Record<string, { id: string; type: string; name: string }>;
let events: string[];
let tokenCreate: ReturnType<typeof vi.fn>;
let tokenInvalidate: ReturnType<typeof vi.fn>;
let tokenFindByUser: ReturnType<typeof vi.fn>;
let sendInvite: ReturnType<typeof vi.fn>;
let service: OwnerTeamService;

function row(over: Partial<Row> & Pick<Row, 'id' | 'email'>): Row {
  return {
    ownerAccountId: 'account-1',
    passwordHash: 'hash',
    role: 'owner_admin',
    status: 'active',
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    lastLoginAt: null,
    ...over,
  };
}

function fakePrisma(): PrismaClient {
  const ownerUser = {
    findMany: ({ where }: { where: { ownerAccountId: string } }) =>
      Promise.resolve(rows.filter((r) => r.ownerAccountId === where.ownerAccountId)),
    findFirst: ({ where }: { where: { email: { equals: string } } }) =>
      Promise.resolve(rows.find((r) => r.email.toLowerCase() === where.email.equals.toLowerCase()) ?? null),
    create: ({ data }: { data: Partial<Row> }) => {
      events.push('create');
      const created = row({ id: `user-${rows.length + 1}`, email: data.email as string, ...data });
      rows.push(created);
      return Promise.resolve(created);
    },
    update: ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
      events.push('update');
      const target = rows.find((r) => r.id === where.id)!;
      Object.assign(target, data);
      return Promise.resolve(target);
    },
  };
  const tx = {
    $queryRaw: vi.fn(() => {
      events.push('lock');
      return Promise.resolve([]);
    }),
    ownerAccount: {
      findUnique: ({ where }: { where: { id: string } }) => Promise.resolve(accounts[where.id] ?? null),
    },
    ownerUser,
  };
  return {
    ...tx,
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as PrismaClient;
}

beforeEach(() => {
  events = [];
  rows = [
    row({ id: 'owner-1', email: 'coach@example.com' }),
    row({ id: 'mgr-1', email: 'helper@example.com', role: 'owner_manager' }),
  ];
  accounts = { 'account-1': { id: 'account-1', type: 'individual', name: 'TCHS Boosters' } };
  tokenCreate = vi.fn().mockResolvedValue({ id: 'token-1' });
  tokenInvalidate = vi.fn().mockResolvedValue(1);
  tokenFindByUser = vi.fn().mockResolvedValue([]);
  sendInvite = vi.fn().mockResolvedValue(undefined);
  service = new OwnerTeamService(
    fakePrisma(),
    {
      create: tokenCreate,
      invalidateAllForUser: tokenInvalidate,
      findByUserId: tokenFindByUser,
    } as unknown as Pick<IPasswordResetTokenRepository, 'create' | 'invalidateAllForUser' | 'findByUserId'>,
    { sendOwnerInviteEmail: sendInvite } as unknown as Pick<AuthEmailService, 'sendOwnerInviteEmail'>,
    () => NOW,
  );
});

describe('list', () => {
  it('shows each login with its level and marks the caller, and hides removed logins', async () => {
    rows.push(row({ id: 'gone-1', email: 'gone@example.com', status: 'disabled' }));
    rows.push(row({ id: 'inv-1', email: 'new@example.com', role: 'owner_manager', status: 'invited' }));
    rows.push(row({ id: 'other-1', email: 'other@example.com', ownerAccountId: 'account-2' }));

    const members = await service.list('account-1', 'owner-1');

    expect(members.map((m) => [m.email, m.level, m.status, m.isYou])).toEqual([
      ['coach@example.com', 'owner', 'active', true],
      ['helper@example.com', 'manager', 'active', false],
      ['new@example.com', 'manager', 'invited', false],
    ]);
  });

  it('never returns a password hash', async () => {
    const members = await service.list('account-1', 'owner-1');

    expect(JSON.stringify(members)).not.toContain('hash');
  });
});

describe('invite', () => {
  it('creates an invited login on the same account with a password nobody knows', async () => {
    const result = await service.invite('account-1', 'coach@example.com', { email: 'Parent@Example.com ', level: 'manager' });

    expect(result.emailSent).toBe(true);
    expect(result.member).toMatchObject({ email: 'parent@example.com', level: 'manager', status: 'invited' });
    const created = rows.find((r) => r.email === 'parent@example.com')!;
    expect(created.ownerAccountId).toBe('account-1');
    expect(created.role).toBe('owner_manager');
    expect(created.status).toBe('invited');
    expect(created.passwordHash).toMatch(/^hashed:\d+$/);
  });

  it('stores only a hash of a 7-day token and emails the token itself', async () => {
    await service.invite('account-1', 'coach@example.com', { email: 'parent@example.com', level: 'owner' });

    const stored = (tokenCreate.mock.calls as unknown[][])[0]![0] as {
      tokenHash: string;
      userType: string;
      email: string;
      expiresAt: Date;
    };
    const sent = (sendInvite.mock.calls as unknown[][])[0]![0] as {
      to: string;
      token: string;
      accountName: string;
      invitedBy: string;
      level: string;
    };
    expect(stored.userType).toBe('owner_user');
    expect(stored.tokenHash).toBe(sha256(sent.token));
    expect(stored.expiresAt.getTime()).toBe(NOW.getTime() + 7 * 24 * 60 * 60 * 1000);
    expect(sent).toMatchObject({
      to: 'parent@example.com',
      accountName: 'TCHS Boosters',
      invitedBy: 'coach@example.com',
      level: 'owner',
    });
  });

  it('gives an owner the owner role', async () => {
    await service.invite('account-1', 'coach@example.com', { email: 'parent@example.com', level: 'owner' });

    expect(rows.find((r) => r.email === 'parent@example.com')!.role).toBe('owner_admin');
  });

  it('uses the association roles on an association account', async () => {
    accounts['account-1'] = { id: 'account-1', type: 'association', name: 'Storm FC' };

    await service.invite('account-1', 'coach@example.com', { email: 'a@example.com', level: 'owner' });
    await service.invite('account-1', 'coach@example.com', { email: 'b@example.com', level: 'manager' });

    expect(rows.find((r) => r.email === 'a@example.com')!.role).toBe('association_admin');
    expect(rows.find((r) => r.email === 'b@example.com')!.role).toBe('association_operator');
  });

  it('keeps the login and says the email failed when the email cannot be sent', async () => {
    sendInvite.mockRejectedValue(new Error('smtp down'));

    const result = await service.invite('account-1', 'coach@example.com', { email: 'parent@example.com', level: 'manager' });

    expect(result.emailSent).toBe(false);
    expect(rows.some((r) => r.email === 'parent@example.com')).toBe(true);
  });

  it('refuses an email that already has a login on another account', async () => {
    rows.push(row({ id: 'x-1', email: 'taken@example.com', ownerAccountId: 'account-2' }));

    await expect(
      service.invite('account-1', 'coach@example.com', { email: 'TAKEN@example.com', level: 'manager' }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(sendInvite).not.toHaveBeenCalled();
  });

  it('refuses someone already on the team', async () => {
    await expect(
      service.invite('account-1', 'coach@example.com', { email: 'helper@example.com', level: 'owner' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('invites a removed login again with the new role', async () => {
    rows.push(row({ id: 'gone-1', email: 'gone@example.com', role: 'owner_admin', status: 'disabled' }));

    const result = await service.invite('account-1', 'coach@example.com', { email: 'gone@example.com', level: 'manager' });

    const again = rows.find((r) => r.id === 'gone-1')!;
    expect(again.status).toBe('invited');
    expect(again.role).toBe('owner_manager');
    expect(result.member.id).toBe('gone-1');
    expect(rows.filter((r) => r.email === 'gone@example.com')).toHaveLength(1);
  });

  it('stops at ten logins on one account', async () => {
    for (let i = 0; i < 8; i += 1) rows.push(row({ id: `m-${i}`, email: `m${i}@example.com`, role: 'owner_manager' }));

    await expect(
      service.invite('account-1', 'coach@example.com', { email: 'eleventh@example.com', level: 'manager' }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('takes the account lock before it writes', async () => {
    await service.invite('account-1', 'coach@example.com', { email: 'parent@example.com', level: 'manager' });

    expect(events.indexOf('lock')).toBeGreaterThanOrEqual(0);
    expect(events.indexOf('lock')).toBeLessThan(events.indexOf('create'));
  });
});

describe('changeLevel', () => {
  it('makes a manager an owner', async () => {
    const member = await service.changeLevel('account-1', 'mgr-1', 'owner', 'owner-1');

    expect(member.level).toBe('owner');
    expect(rows.find((r) => r.id === 'mgr-1')!.role).toBe('owner_admin');
  });

  it('turns an owner into a manager while another active owner remains', async () => {
    await service.changeLevel('account-1', 'mgr-1', 'owner', 'owner-1');

    await service.changeLevel('account-1', 'owner-1', 'manager', 'mgr-1');

    expect(rows.find((r) => r.id === 'owner-1')!.role).toBe('owner_manager');
  });

  it('never demotes the last owner', async () => {
    await expect(service.changeLevel('account-1', 'owner-1', 'manager', 'owner-1')).rejects.toBeInstanceOf(ConflictError);
    expect(rows.find((r) => r.id === 'owner-1')!.role).toBe('owner_admin');
  });

  it('does not count an invited owner as the owner who remains', async () => {
    rows.push(row({ id: 'inv-owner', email: 'soon@example.com', role: 'owner_admin', status: 'invited' }));

    await expect(service.changeLevel('account-1', 'owner-1', 'manager', 'owner-1')).rejects.toBeInstanceOf(ConflictError);
  });

  it('does not touch a login on another account', async () => {
    rows.push(row({ id: 'other-1', email: 'other@example.com', ownerAccountId: 'account-2' }));

    await expect(service.changeLevel('account-1', 'other-1', 'manager', 'owner-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('takes the account lock before it writes', async () => {
    await service.changeLevel('account-1', 'mgr-1', 'owner', 'owner-1');

    expect(events.indexOf('lock')).toBeLessThan(events.indexOf('update'));
  });
});

describe('remove', () => {
  it('removes a manager by disabling the login, keeping the row', async () => {
    await service.remove('account-1', 'mgr-1');

    expect(rows.find((r) => r.id === 'mgr-1')!.status).toBe('disabled');
  });

  it('never removes the last owner', async () => {
    await expect(service.remove('account-1', 'owner-1')).rejects.toBeInstanceOf(ConflictError);
    expect(rows.find((r) => r.id === 'owner-1')!.status).toBe('active');
  });

  it('lets an owner step down once another owner is active', async () => {
    await service.changeLevel('account-1', 'mgr-1', 'owner', 'owner-1');

    await service.remove('account-1', 'owner-1');

    expect(rows.find((r) => r.id === 'owner-1')!.status).toBe('disabled');
  });

  it('can cancel an invitation that was never accepted', async () => {
    rows.push(row({ id: 'inv-1', email: 'soon@example.com', role: 'owner_manager', status: 'invited' }));

    await service.remove('account-1', 'inv-1');

    expect(rows.find((r) => r.id === 'inv-1')!.status).toBe('disabled');
  });

  it('does not touch a login on another account', async () => {
    rows.push(row({ id: 'other-1', email: 'other@example.com', ownerAccountId: 'account-2' }));

    await expect(service.remove('account-1', 'other-1')).rejects.toBeInstanceOf(NotFoundError);
    expect(rows.find((r) => r.id === 'other-1')!.status).toBe('active');
  });

  it('takes the account lock before it writes', async () => {
    await service.remove('account-1', 'mgr-1');

    expect(events.indexOf('lock')).toBeLessThan(events.indexOf('update'));
  });
});

describe('resendInvite', () => {
  beforeEach(() => {
    rows.push(row({ id: 'inv-1', email: 'soon@example.com', role: 'owner_manager', status: 'invited' }));
  });

  it('replaces the open token with a fresh one and emails it', async () => {
    const result = await service.resendInvite('account-1', 'inv-1', 'coach@example.com');

    expect(result.emailSent).toBe(true);
    expect(tokenInvalidate).toHaveBeenCalledWith('inv-1', 'owner_user');
    expect(tokenCreate).toHaveBeenCalledTimes(1);
    expect(sendInvite).toHaveBeenCalledTimes(1);
  });

  it('waits a minute between emails to the same person', async () => {
    tokenFindByUser.mockResolvedValue([{ createdAt: new Date(NOW.getTime() - 30 * 1000) }]);

    await expect(service.resendInvite('account-1', 'inv-1', 'coach@example.com')).rejects.toBeInstanceOf(ConflictError);
    expect(sendInvite).not.toHaveBeenCalled();
  });

  it('only resends to someone who has not accepted yet', async () => {
    await expect(service.resendInvite('account-1', 'mgr-1', 'coach@example.com')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('does not touch a login on another account', async () => {
    rows.push(row({ id: 'other-1', email: 'other@example.com', ownerAccountId: 'account-2', status: 'invited' }));

    await expect(service.resendInvite('account-1', 'other-1', 'coach@example.com')).rejects.toBeInstanceOf(NotFoundError);
  });
});

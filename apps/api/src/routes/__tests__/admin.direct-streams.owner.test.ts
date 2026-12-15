/**
 * A team page belongs to an owner account the super admin chooses, never "whichever account is
 * oldest". The account must have at least one active Owner, so every team page always has someone
 * who can answer for it (and get paid).
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- supertest's res.body is typed `any` */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, formatErrorResponse } from '../../lib/errors';
import { createAdminDirectStreamsRouter } from '../admin.direct-streams';

vi.mock('../../middleware/adminAuth', () => ({
  requireAdminAuth: (_req: Request, _res: Response, next: NextFunction) => next(),
  requireSuperAdmin: (_req: Request, _res: Response, next: NextFunction) => next(),
}));

vi.mock('../../lib/encryption', () => ({ hashPassword: vi.fn().mockResolvedValue('hashed') }));
vi.mock('../../lib/email', () => ({ getEmailProvider: () => ({}) }));
vi.mock('../../lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const db = vi.hoisted(() => {
  const d = {
    ownerAccount: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
    directStream: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    game: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  };
  d.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(d));
  return d;
});
vi.mock('../../lib/prisma', () => ({ prisma: db }));

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_B = '22222222-2222-4222-8222-222222222222';

function account(id: string, roles: string[], extra: Record<string, unknown> = {}) {
  return {
    id,
    name: `Account ${id.slice(0, 1)}`,
    contactEmail: `${id.slice(0, 1)}@example.com`,
    marketplaceSellerKey: 'seller-1',
    paymentsConnectedAt: new Date('2026-12-01T00:00:00.000Z'),
    users: roles.map((role, i) => ({ id: `u${i}`, email: `u${i}@example.com`, role, status: 'active' })),
    ...extra,
  };
}

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/admin/direct-streams', createAdminDirectStreamsRouter());
  a.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json(formatErrorResponse(err));
    }
    throw err;
  });
  return a;
}

const NEW_PAGE = { slug: 'tchs', title: 'TCHS', adminPassword: 'long-enough-password' };

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(db));
  db.directStream.findUnique.mockResolvedValue(null);
  db.game.findFirst.mockResolvedValue(null);
  db.game.create.mockResolvedValue({ id: 'game-1' });
  db.directStream.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
    Promise.resolve({
      id: 'page-1',
      status: 'active',
      createdAt: new Date(),
      ...data,
      ownerAccount: { id: data.ownerAccountId, name: 'x', contactEmail: 'x@example.com' },
      game: { id: 'game-1', title: 'g' },
    }),
  );
  db.ownerAccount.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
    Promise.resolve(
      where.id === ACCOUNT_A ? account(ACCOUNT_A, ['owner_admin']) : where.id === ACCOUNT_B ? account(ACCOUNT_B, ['owner_admin', 'owner_manager']) : null,
    ),
  );
});

describe('GET /api/admin/direct-streams/owner-accounts', () => {
  it('lists each account with the people who can run it', async () => {
    db.ownerAccount.findMany.mockResolvedValue([
      account(ACCOUNT_A, ['owner_admin']),
      account(ACCOUNT_B, ['owner_admin', 'owner_manager']),
    ]);

    const res = await request(app()).get('/api/admin/direct-streams/owner-accounts');

    expect(res.status).toBe(200);
    expect(res.body.accounts).toHaveLength(2);
    expect(res.body.accounts[1]).toMatchObject({
      id: ACCOUNT_B,
      ownerCount: 1,
      members: [
        { email: 'u0@example.com', level: 'owner' },
        { email: 'u1@example.com', level: 'manager' },
      ],
    });
  });

  it('never returns a password hash or payment key', async () => {
    db.ownerAccount.findMany.mockResolvedValue([account(ACCOUNT_A, ['owner_admin'])]);

    const res = await request(app()).get('/api/admin/direct-streams/owner-accounts');

    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|marketplaceSellerKey|seller-1/);
  });
});

describe('POST /api/admin/direct-streams', () => {
  it('refuses a new team page that names no owner account', async () => {
    const res = await request(app()).post('/api/admin/direct-streams').send(NEW_PAGE);

    expect(res.status).toBe(400);
    expect(db.directStream.create).not.toHaveBeenCalled();
    expect(db.ownerAccount.findFirst).not.toHaveBeenCalled();
  });

  it('refuses an owner account that does not exist', async () => {
    const res = await request(app())
      .post('/api/admin/direct-streams')
      .send({ ...NEW_PAGE, ownerAccountId: '33333333-3333-4333-8333-333333333333' });

    expect(res.status).toBe(404);
    expect(db.directStream.create).not.toHaveBeenCalled();
  });

  it('refuses an account with no active owner', async () => {
    db.ownerAccount.findUnique.mockResolvedValue(account(ACCOUNT_A, ['owner_manager']));

    const res = await request(app()).post('/api/admin/direct-streams').send({ ...NEW_PAGE, ownerAccountId: ACCOUNT_A });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/owner/i);
    expect(db.directStream.create).not.toHaveBeenCalled();
  });

  it('creates the page, and its game, on the account that was chosen', async () => {
    const res = await request(app()).post('/api/admin/direct-streams').send({ ...NEW_PAGE, ownerAccountId: ACCOUNT_B });

    expect(res.status).toBe(201);
    expect(db.directStream.create.mock.calls[0][0].data.ownerAccountId).toBe(ACCOUNT_B);
    expect(db.game.create.mock.calls[0][0].data.ownerAccountId).toBe(ACCOUNT_B);
    expect(db.ownerAccount.findFirst).not.toHaveBeenCalled();
  });

  it('checks the chosen account, not another, can take payments before a paywall', async () => {
    db.ownerAccount.findUnique.mockResolvedValue(
      account(ACCOUNT_A, ['owner_admin'], { marketplaceSellerKey: null, paymentsConnectedAt: null }),
    );

    const res = await request(app())
      .post('/api/admin/direct-streams')
      .send({ ...NEW_PAGE, ownerAccountId: ACCOUNT_A, paywallEnabled: true, priceInCents: 500 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PAYMENTS_NOT_CONNECTED');
    expect(db.directStream.create).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/admin/direct-streams/:id', () => {
  beforeEach(() => {
    db.directStream.findUnique.mockResolvedValue({
      paywallEnabled: false,
      priceInCents: 0,
      ownerAccountId: ACCOUNT_A,
      gameId: 'game-1',
    });
    db.directStream.update.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({
        id: 'page-1',
        slug: 'tchs',
        title: 'TCHS',
        status: 'active',
        updatedAt: new Date(),
        ...data,
        ownerAccount: { id: data.ownerAccountId ?? ACCOUNT_A, name: 'x', contactEmail: 'x@example.com' },
      }),
    );
    db.game.update.mockResolvedValue({});
  });

  it('moves a team page, and its game, to another account', async () => {
    const res = await request(app()).patch('/api/admin/direct-streams/page-1').send({ ownerAccountId: ACCOUNT_B });

    expect(res.status).toBe(200);
    expect(db.directStream.update.mock.calls[0][0].data.ownerAccountId).toBe(ACCOUNT_B);
    expect(db.game.update).toHaveBeenCalledWith({ where: { id: 'game-1' }, data: { ownerAccountId: ACCOUNT_B } });
    expect(res.body.stream.ownerAccount.id).toBe(ACCOUNT_B);
  });

  it('refuses a move to an account with no active owner, and changes nothing', async () => {
    db.ownerAccount.findUnique.mockResolvedValue(account(ACCOUNT_B, ['owner_manager']));

    const res = await request(app()).patch('/api/admin/direct-streams/page-1').send({ ownerAccountId: ACCOUNT_B });

    expect(res.status).toBe(400);
    expect(db.directStream.update).not.toHaveBeenCalled();
    expect(db.game.update).not.toHaveBeenCalled();
  });

  it('refuses a move to an account that does not exist', async () => {
    const res = await request(app())
      .patch('/api/admin/direct-streams/page-1')
      .send({ ownerAccountId: '33333333-3333-4333-8333-333333333333' });

    expect(res.status).toBe(404);
    expect(db.directStream.update).not.toHaveBeenCalled();
  });

  it('keeps a paid page from landing on an account that cannot be paid', async () => {
    db.directStream.findUnique.mockResolvedValue({
      paywallEnabled: true,
      priceInCents: 500,
      ownerAccountId: ACCOUNT_A,
      gameId: 'game-1',
    });
    db.ownerAccount.findUnique.mockResolvedValue(
      account(ACCOUNT_B, ['owner_admin'], { marketplaceSellerKey: null, paymentsConnectedAt: null }),
    );

    const res = await request(app()).patch('/api/admin/direct-streams/page-1').send({ ownerAccountId: ACCOUNT_B });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PAYMENTS_NOT_CONNECTED');
    expect(db.directStream.update).not.toHaveBeenCalled();
  });

  it('leaves the owner alone when none is sent', async () => {
    const res = await request(app()).patch('/api/admin/direct-streams/page-1').send({ title: 'TCHS Varsity' });

    expect(res.status).toBe(200);
    expect(db.directStream.update.mock.calls[0][0].data).not.toHaveProperty('ownerAccountId');
    expect(db.game.update).not.toHaveBeenCalled();
  });

  it('does nothing extra when the page is already on that account', async () => {
    const res = await request(app()).patch('/api/admin/direct-streams/page-1').send({ ownerAccountId: ACCOUNT_A });

    expect(res.status).toBe(200);
    expect(db.game.update).not.toHaveBeenCalled();
  });
});

/**
 * An Owner sets a team page's season pass in the owner portal. A Manager can see it but not
 * change it, and it can only be turned on once the coach can take payments.
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- supertest's res.body is typed `any` */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, formatErrorResponse } from '../../lib/errors';

const who = vi.hoisted(() => ({ role: 'owner_admin' as string }));

vi.mock('../../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../../middleware/auth')>('../../middleware/auth');
  return {
    ...actual,
    requireOwnerAuth: (req: Request & { ownerAccountId?: string; ownerRole?: string }, _res: Response, next: NextFunction) => {
      req.ownerAccountId = 'account-1';
      req.ownerRole = who.role;
      next();
    },
  };
});

const db = vi.hoisted(() => ({
  directStream: { findFirst: vi.fn(), update: vi.fn() },
  ownerAccount: { findUnique: vi.fn() },
  entitlement: { updateMany: vi.fn() },
}));
vi.mock('../../lib/prisma', () => ({ prisma: db }));

import { createOwnersSeasonPassRouter } from '../owners.season-pass';

const END = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
const PAGE = {
  id: 'page-1',
  seasonPassEnabled: true,
  seasonPassPriceInCents: 5000,
  seasonStartsAt: null,
  seasonEndsAt: END,
  seasonLabel: 'Spring',
};
const READY = { marketplaceSellerKey: 'seller-1', paymentsConnectedAt: new Date('2026-12-01') };

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/owners', createOwnersSeasonPassRouter());
  a.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json(formatErrorResponse(err));
    }
    throw err;
  });
  return a;
}

const body = {
  enabled: true,
  priceInCents: 4000,
  startsAt: null,
  endsAt: END.toISOString(),
  label: 'Spring',
};

beforeEach(() => {
  vi.clearAllMocks();
  who.role = 'owner_admin';
  db.directStream.findFirst.mockResolvedValue(PAGE);
  db.directStream.update.mockResolvedValue(PAGE);
  db.ownerAccount.findUnique.mockResolvedValue(READY);
  db.entitlement.updateMany.mockResolvedValue({ count: 0 });
});

describe('GET /api/owners/direct-streams/:id/season-pass', () => {
  it("shows the team page's season pass, to Managers too", async () => {
    who.role = 'owner_manager';
    const res = await request(app()).get('/api/owners/direct-streams/page-1/season-pass');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      enabled: true,
      priceInCents: 5000,
      startsAt: null,
      endsAt: END.toISOString(),
      label: 'Spring',
    });
    expect(db.directStream.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'page-1', ownerAccountId: 'account-1' } }),
    );
  });

  it('is 404 for a team page of another account', async () => {
    db.directStream.findFirst.mockResolvedValue(null);
    expect((await request(app()).get('/api/owners/direct-streams/page-9/season-pass')).status).toBe(404);
  });
});

describe('PUT /api/owners/direct-streams/:id/season-pass', () => {
  it('saves an Owner\'s settings', async () => {
    db.directStream.update.mockResolvedValue({ ...PAGE, seasonPassPriceInCents: 4000 });

    const res = await request(app()).put('/api/owners/direct-streams/page-1/season-pass').send(body);

    expect(res.status).toBe(200);
    expect(res.body.priceInCents).toBe(4000);
    expect(db.directStream.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'page-1' }, data: expect.objectContaining({ seasonPassPriceInCents: 4000 }) }),
    );
  });

  it('refuses a Manager', async () => {
    who.role = 'owner_manager';
    const res = await request(app()).put('/api/owners/direct-streams/page-1/season-pass').send(body);
    expect(res.status).toBe(403);
    expect(db.directStream.update).not.toHaveBeenCalled();
  });

  it('refuses to turn it on before the coach can take payments', async () => {
    db.ownerAccount.findUnique.mockResolvedValue({ marketplaceSellerKey: null, paymentsConnectedAt: null });
    const res = await request(app()).put('/api/owners/direct-streams/page-1/season-pass').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PAYMENTS_NOT_CONNECTED');
    expect(db.directStream.update).not.toHaveBeenCalled();
  });

  it('can turn it off before payments are connected', async () => {
    db.ownerAccount.findUnique.mockResolvedValue({ marketplaceSellerKey: null, paymentsConnectedAt: null });
    const res = await request(app()).put('/api/owners/direct-streams/page-1/season-pass').send({ enabled: false });
    expect(res.status).toBe(200);
  });

  it('explains a bad price or date', async () => {
    const res = await request(app())
      .put('/api/owners/direct-streams/page-1/season-pass')
      .send({ ...body, priceInCents: 50 });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('at least $1');
  });

  it('is 404 for a team page of another account', async () => {
    db.directStream.findFirst.mockResolvedValue(null);
    const res = await request(app()).put('/api/owners/direct-streams/page-9/season-pass').send(body);
    expect(res.status).toBe(404);
    expect(db.directStream.update).not.toHaveBeenCalled();
  });
});

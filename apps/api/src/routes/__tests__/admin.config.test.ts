/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/unbound-method -- async fakes stand in for Prisma */
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminFind = vi.fn();
const ownerFindFirst = vi.fn();
vi.mock('../../lib/prisma', () => ({
  prisma: {
    adminAccount: { findUnique: (...a: unknown[]): unknown => adminFind(...a) },
    ownerAccount: { findFirst: (...a: unknown[]): unknown => ownerFindFirst(...a) },
    adminAuditLog: { create: vi.fn().mockResolvedValue({}) },
  },
}));

import { signAdminSession } from '../../lib/admin-session';
import { errorHandler } from '../../middleware/errorHandler';
import type { IPlatformFeeReader, IPlatformFeeWriter } from '../../services/PlatformFeeService';
import { createAdminConfigRouter, createPublicPlatformFeeRouter } from '../admin.config';

type FakeFees = IPlatformFeeReader & IPlatformFeeWriter & { bps: number; overrides: Map<string, number | null> };

function fakeFees(): FakeFees {
  const f: FakeFees = {
    bps: 1000,
    overrides: new Map<string, number | null>(),
    getConfig: vi.fn(async () => ({ platformFeeBps: f.bps, updatedAt: null })),
    getDefaultFeeBps: vi.fn(async () => f.bps),
    feeBpsForOwner: vi.fn(async (id: string | null | undefined) => (id && f.overrides.get(id) != null ? (f.overrides.get(id) as number) : f.bps)),
    setDefaultFeeBps: vi.fn(async (bps: number) => {
      if (bps > 3000) throw Object.assign(new Error('too high'), { statusCode: 400, code: 'BAD_REQUEST' });
      f.bps = bps;
      return { platformFeeBps: bps, updatedAt: null };
    }),
    setOwnerOverride: vi.fn(async (id: string, bps: number | null) => {
      f.overrides.set(id, bps);
    }),
  };
  return f;
}

let fees: ReturnType<typeof fakeFees>;

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/admin/config', createAdminConfigRouter(fees));
  a.use('/api/public', createPublicPlatformFeeRouter(fees));
  a.use(errorHandler);
  return a;
}

const asRole = (role: string) => {
  adminFind.mockResolvedValue({ role, status: 'active' });
  return `Bearer ${signAdminSession('admin-1')}`;
};

describe('platform fee settings', () => {
  beforeEach(() => {
    process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret';
    fees = fakeFees();
    adminFind.mockReset();
    ownerFindFirst.mockReset();
  });

  it('shows any admin the current fee and the ceiling', async () => {
    const res = await request(app()).get('/api/admin/config').set('Authorization', asRole('support_admin'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ platformFeeBps: 1000, maxPlatformFeeBps: 3000 });
  });

  it('lets a super admin set the fee to 5%', async () => {
    const res = await request(app())
      .patch('/api/admin/config')
      .set('Authorization', asRole('super_admin'))
      .send({ platformFeeBps: 500 });
    expect(res.status).toBe(200);
    expect(res.body.platformFeeBps).toBe(500);
    expect(fees.setDefaultFeeBps).toHaveBeenCalledWith(500, 'admin-1');
  });

  it('keeps support admins and signed-out callers from changing the fee', async () => {
    const support = await request(app())
      .patch('/api/admin/config')
      .set('Authorization', asRole('support_admin'))
      .send({ platformFeeBps: 0 });
    expect(support.status).toBe(401);
    const anon = await request(app()).patch('/api/admin/config').send({ platformFeeBps: 0 });
    expect(anon.status).toBe(401);
    expect(fees.setDefaultFeeBps).not.toHaveBeenCalled();
  });

  it('refuses a fee outside 0 to 30%', async () => {
    for (const platformFeeBps of [3001, -5, 2.5, '500']) {
      const res = await request(app())
        .patch('/api/admin/config')
        .set('Authorization', asRole('super_admin'))
        .send({ platformFeeBps });
      expect(res.status).toBe(400);
    }
    expect(fees.setDefaultFeeBps).not.toHaveBeenCalled();
  });

  it("finds a coach by email and shows their override and effective fee", async () => {
    fees.bps = 500;
    ownerFindFirst.mockResolvedValue({ id: 'coach-1', name: 'Acel Test School', contactEmail: 'coach@x.com', platformFeeBpsOverride: null });
    const res = await request(app())
      .get('/api/admin/config/owner-fee')
      .query({ email: 'Coach@X.com' })
      .set('Authorization', asRole('super_admin'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ownerAccountId: 'coach-1',
      name: 'Acel Test School',
      contactEmail: 'coach@x.com',
      overrideBps: null,
      effectiveBps: 500,
    });
  });

  it('404s for an unknown coach email', async () => {
    ownerFindFirst.mockResolvedValue(null);
    const res = await request(app())
      .get('/api/admin/config/owner-fee')
      .query({ email: 'nobody@x.com' })
      .set('Authorization', asRole('super_admin'));
    expect(res.status).toBe(404);
  });

  it('sets and clears a coach override (super admin only)', async () => {
    const set = await request(app())
      .put('/api/admin/config/owners/coach-1/fee')
      .set('Authorization', asRole('super_admin'))
      .send({ platformFeeBps: 0 });
    expect(set.status).toBe(200);
    expect(fees.setOwnerOverride).toHaveBeenCalledWith('coach-1', 0);

    const clear = await request(app())
      .put('/api/admin/config/owners/coach-1/fee')
      .set('Authorization', asRole('super_admin'))
      .send({ platformFeeBps: null });
    expect(clear.status).toBe(200);
    expect(fees.setOwnerOverride).toHaveBeenLastCalledWith('coach-1', null);

    const support = await request(app())
      .put('/api/admin/config/owners/coach-1/fee')
      .set('Authorization', asRole('support_admin'))
      .send({ platformFeeBps: 0 });
    expect(support.status).toBe(401);
  });

  it('tells the public site the current fee', async () => {
    fees.bps = 500;
    const res = await request(app()).get('/api/public/platform-fee');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ platformFeeBps: 500 });
  });
});

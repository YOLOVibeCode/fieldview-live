import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUnique = vi.fn();
vi.mock('../../lib/prisma', () => ({
  prisma: { adminAccount: { findUnique: (...a: unknown[]): unknown => findUnique(...a) } },
}));

import { signAdminSession } from '../../lib/admin-session';
import { requireAdminAuth, requireSuperAdmin } from '../adminAuth';
import type { AuthRequest } from '../auth';
import { errorHandler } from '../errorHandler';

function app() {
  const a = express();
  a.get('/admin', requireAdminAuth, (req: AuthRequest, res) => {
    res.json({ id: req.adminUserId, role: req.role });
  });
  a.get('/super', requireAdminAuth, requireSuperAdmin, (_req, res) => {
    res.json({ ok: true });
  });
  a.use(errorHandler);
  return a;
}

describe('requireAdminAuth', () => {
  beforeEach(() => {
    process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret';
    findUnique.mockReset();
  });

  it('accepts a signed session and loads the role from the database', async () => {
    findUnique.mockResolvedValue({ role: 'support_admin', status: 'active' });
    const res = await request(app())
      .get('/admin')
      .set('Authorization', `Bearer ${signAdminSession('admin-1')}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 'admin-1', role: 'support_admin' });
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'admin-1' } }));
  });

  it('rejects a forged old-format token without touching the database', async () => {
    const res = await request(app())
      .get('/admin')
      .set('Authorization', 'Bearer admin_session_admin-1_1700000000000');
    expect(res.status).toBe(401);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('rejects a missing token', async () => {
    const res = await request(app()).get('/admin');
    expect(res.status).toBe(401);
  });

  it('rejects a suspended admin', async () => {
    findUnique.mockResolvedValue({ role: 'super_admin', status: 'suspended' });
    const res = await request(app())
      .get('/admin')
      .set('Authorization', `Bearer ${signAdminSession('admin-1')}`);
    expect(res.status).toBe(401);
  });

  it('rejects a deleted admin', async () => {
    findUnique.mockResolvedValue(null);
    const res = await request(app())
      .get('/admin')
      .set('Authorization', `Bearer ${signAdminSession('gone')}`);
    expect(res.status).toBe(401);
  });

  it('keeps support admins off super-admin routes', async () => {
    findUnique.mockResolvedValue({ role: 'support_admin', status: 'active' });
    const res = await request(app())
      .get('/super')
      .set('Authorization', `Bearer ${signAdminSession('admin-1')}`);
    expect(res.status).toBe(401);
  });

  it('lets super admins onto super-admin routes', async () => {
    findUnique.mockResolvedValue({ role: 'super_admin', status: 'active' });
    const res = await request(app())
      .get('/super')
      .set('Authorization', `Bearer ${signAdminSession('admin-1')}`);
    expect(res.status).toBe(200);
  });
});

/* eslint-disable @typescript-eslint/require-await -- async fakes stand in for the service */
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminFind = vi.fn();
const auditCreate = vi.fn().mockResolvedValue({});
vi.mock('../../lib/prisma', () => ({
  prisma: {
    adminAccount: { findUnique: (...a: unknown[]): unknown => adminFind(...a) },
    adminAuditLog: { create: (...a: unknown[]): unknown => auditCreate(...a) },
  },
}));

import { signAdminSession } from '../../lib/admin-session';
import { NotFoundError } from '../../lib/errors';
import { errorHandler } from '../../middleware/errorHandler';
import type { AnnouncementRecord, IAnnouncementReader, IAnnouncementWriter } from '../../services/AnnouncementService';
import { createAdminAnnouncementsRouter, createPublicAnnouncementsRouter } from '../admin.announcements';

const ID = '7b0a4f0e-5f0b-4a53-9d43-0d1f5a1c2b3c';

function record(over: Partial<AnnouncementRecord> = {}): AnnouncementRecord {
  return {
    id: ID,
    message: 'Season passes are here.',
    createdAt: new Date('2026-12-16T18:00:00Z'),
    expiresAt: null,
    endedAt: null,
    status: 'active',
    ...over,
  };
}

type Fake = IAnnouncementReader & IAnnouncementWriter;
let service: { [K in keyof Fake]: ReturnType<typeof vi.fn> };

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/admin/announcements', createAdminAnnouncementsRouter(service as unknown as Fake));
  a.use('/api/public', createPublicAnnouncementsRouter(service as unknown as Fake));
  a.use(errorHandler);
  return a;
}

const asRole = (role: string) => {
  adminFind.mockResolvedValue({ role, status: 'active' });
  return `Bearer ${signAdminSession('admin-1')}`;
};

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret';
  adminFind.mockReset();
  auditCreate.mockClear();
  service = {
    listActive: vi.fn().mockResolvedValue([
      { id: ID, message: 'Season passes are here.', createdAt: new Date('2026-12-16T18:00:00Z'), expiresAt: null },
    ]),
    listRecent: vi.fn().mockResolvedValue([record()]),
    create: vi.fn().mockImplementation((input: { message: string; hours: number | null }) =>
      Promise.resolve(record({ message: input.message })),
    ),
    end: vi.fn().mockResolvedValue(record({ status: 'ended', endedAt: new Date('2026-12-16T19:00:00Z') })),
  };
});

describe('announcements: the super admin page', () => {
  it('posts an announcement as a super admin and records who did it', async () => {
    const res = await request(app())
      .post('/api/admin/announcements')
      .set('Authorization', asRole('super_admin'))
      .send({ message: '  Season passes are here.  ', hours: 24 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: ID, message: 'Season passes are here.', status: 'active' });
    expect(service.create).toHaveBeenCalledWith({ message: 'Season passes are here.', hours: 24, adminAccountId: 'admin-1' });
    await vi.waitFor(() =>
      expect(auditCreate).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ adminUserId: 'admin-1', actionType: 'announcement_create' }) }),
      ),
    );
  });

  it('takes "until I end it" as hours: null', async () => {
    const res = await request(app())
      .post('/api/admin/announcements')
      .set('Authorization', asRole('super_admin'))
      .send({ message: 'Welcome', hours: null });
    expect(res.status).toBe(201);
    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ hours: null }));
  });

  it('refuses a support admin, and anyone who is not signed in', async () => {
    const support = await request(app())
      .post('/api/admin/announcements')
      .set('Authorization', asRole('support_admin'))
      .send({ message: 'Hello', hours: 1 });
    expect(support.status).toBe(401);

    const nobody = await request(app()).post('/api/admin/announcements').send({ message: 'Hello', hours: 1 });
    expect(nobody.status).toBe(401);

    const end = await request(app()).post(`/api/admin/announcements/${ID}/end`).set('Authorization', asRole('support_admin'));
    expect(end.status).toBe(401);
    expect(service.create).not.toHaveBeenCalled();
    expect(service.end).not.toHaveBeenCalled();
  });

  it('refuses an empty or oversized message, and a bad length of time', async () => {
    const auth = asRole('super_admin');
    const bad: unknown[] = [
      { message: '   ', hours: 1 },
      { message: 'x'.repeat(501), hours: 1 },
      { message: 'Hello', hours: 0 },
      { message: 'Hello', hours: 721 },
      { message: 'Hello', hours: 1.5 },
      { message: 'Hello' },
      { message: 'Hello', hours: 1, extra: true },
    ];
    for (const body of bad) {
      const res = await request(app()).post('/api/admin/announcements').set('Authorization', auth).send(body as object);
      expect(res.status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    expect(service.create).not.toHaveBeenCalled();
  });

  it('lists announcements for any admin', async () => {
    const res = await request(app()).get('/api/admin/announcements').set('Authorization', asRole('support_admin'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ maxLength: 500, maxHours: 720 });
    expect(res.body.announcements).toHaveLength(1);
  });

  it('ends an announcement as a super admin', async () => {
    const res = await request(app()).post(`/api/admin/announcements/${ID}/end`).set('Authorization', asRole('super_admin'));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ended');
    expect(service.end).toHaveBeenCalledWith(ID);
  });

  it('answers 404 for an unknown announcement and 400 for a malformed id', async () => {
    service.end.mockRejectedValue(new NotFoundError('Announcement not found'));
    const auth = asRole('super_admin');
    expect((await request(app()).post(`/api/admin/announcements/${ID}/end`).set('Authorization', auth)).status).toBe(404);
    expect((await request(app()).post('/api/admin/announcements/not-an-id/end').set('Authorization', auth)).status).toBe(400);
  });
});

describe('announcements: what every page reads', () => {
  it('gives the active announcements to anyone, with no sign-in', async () => {
    const res = await request(app()).get('/api/public/announcements');
    expect(res.status).toBe(200);
    expect(res.body.announcements).toEqual([
      { id: ID, message: 'Season passes are here.', createdAt: '2026-12-16T18:00:00.000Z', expiresAt: null },
    ]);
    expect(res.headers['cache-control']).toContain('max-age=15');
  });
});

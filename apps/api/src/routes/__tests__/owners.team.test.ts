/**
 * /api/owners/me/team: who is on the account and who may change that. Owners only for changes;
 * a Manager can see the list so the page knows what to show.
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- supertest's res.body is typed `any` */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, ConflictError, formatErrorResponse } from '../../lib/errors';
import type { OwnerTeamService, TeamMember } from '../../services/OwnerTeamService';
import { createOwnersTeamRouter, setOwnerTeamService } from '../owners.team';

const who = vi.hoisted(() => ({ role: 'owner_admin' as string }));

vi.mock('../../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../../middleware/auth')>('../../middleware/auth');
  return {
    ...actual,
    requireOwnerAuth: (
      req: Request & { ownerAccountId?: string; ownerUserId?: string; ownerEmail?: string; ownerRole?: string },
      _res: Response,
      next: NextFunction,
    ) => {
      req.ownerAccountId = 'account-1';
      req.ownerUserId = 'user-1';
      req.ownerEmail = 'coach@example.com';
      req.ownerRole = who.role;
      next();
    },
  };
});
vi.mock('../../lib/prisma', () => ({ prisma: {} }));
vi.mock('../../middleware/rateLimit', () => ({
  ownerInviteRateLimit: (_req: Request, _res: Response, next: NextFunction) => next(),
}));

const UUID = '3f1c2a9e-5b7d-4c1e-8a3f-9d2b6e4c7a10';

const member = (over: Partial<TeamMember> = {}): TeamMember => ({
  id: UUID,
  email: 'helper@example.com',
  role: 'owner_manager',
  level: 'manager',
  status: 'active',
  createdAt: new Date('2026-11-01T00:00:00.000Z'),
  lastLoginAt: null,
  isYou: false,
  ...over,
});

const service = {
  list: vi.fn(),
  invite: vi.fn(),
  resendInvite: vi.fn(),
  changeLevel: vi.fn(),
  remove: vi.fn(),
};

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/owners', createOwnersTeamRouter());
  a.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json(formatErrorResponse(err));
    }
    throw err;
  });
  return a;
}

beforeEach(() => {
  vi.clearAllMocks();
  who.role = 'owner_admin';
  setOwnerTeamService(service as unknown as OwnerTeamService);
});

describe('GET /api/owners/me/team', () => {
  it('lists the logins and says who is asking', async () => {
    service.list.mockResolvedValue([member({ id: 'user-1', email: 'coach@example.com', isYou: true, level: 'owner' })]);

    const res = await request(app()).get('/api/owners/me/team');

    expect(res.status).toBe(200);
    expect(service.list).toHaveBeenCalledWith('account-1', 'user-1');
    expect(res.body.you).toEqual({ id: 'user-1', email: 'coach@example.com', role: 'owner_admin', level: 'owner' });
    expect(res.body.members).toHaveLength(1);
  });

  it('lets a manager see the list', async () => {
    who.role = 'owner_manager';
    service.list.mockResolvedValue([]);

    const res = await request(app()).get('/api/owners/me/team');

    expect(res.status).toBe(200);
    expect(res.body.you.level).toBe('manager');
  });
});

describe('POST /api/owners/me/team/invite', () => {
  it('invites by email and level, and reports whether the email went out', async () => {
    service.invite.mockResolvedValue({ member: member({ status: 'invited' }), emailSent: true });

    const res = await request(app()).post('/api/owners/me/team/invite').send({ email: 'helper@example.com', level: 'manager' });

    expect(res.status).toBe(201);
    expect(service.invite).toHaveBeenCalledWith('account-1', 'coach@example.com', { email: 'helper@example.com', level: 'manager' });
    expect(res.body.emailSent).toBe(true);
    expect(res.body.member.status).toBe('invited');
  });

  it('refuses a manager with 403 and invites nobody', async () => {
    who.role = 'owner_manager';

    const res = await request(app()).post('/api/owners/me/team/invite').send({ email: 'helper@example.com', level: 'manager' });

    expect(res.status).toBe(403);
    expect(service.invite).not.toHaveBeenCalled();
  });

  it.each([
    [{ email: 'not-an-email', level: 'manager' }],
    [{ email: 'a@example.com', level: 'superuser' }],
    [{ level: 'manager' }],
  ])('refuses a bad body %j', async (body) => {
    const res = await request(app()).post('/api/owners/me/team/invite').send(body);

    expect(res.status).toBe(400);
    expect(service.invite).not.toHaveBeenCalled();
  });

  it('passes the service refusal on, such as an email that already has a login', async () => {
    service.invite.mockRejectedValue(new ConflictError('That person is already on this account.'));

    const res = await request(app()).post('/api/owners/me/team/invite').send({ email: 'helper@example.com', level: 'owner' });

    expect(res.status).toBe(409);
  });
});

describe('POST /api/owners/me/team/:userId/resend', () => {
  it('resends an invitation', async () => {
    service.resendInvite.mockResolvedValue({ emailSent: true });

    const res = await request(app()).post(`/api/owners/me/team/${UUID}/resend`);

    expect(res.status).toBe(200);
    expect(service.resendInvite).toHaveBeenCalledWith('account-1', UUID, 'coach@example.com');
    expect(res.body).toEqual({ emailSent: true });
  });

  it('refuses a manager', async () => {
    who.role = 'owner_manager';

    expect((await request(app()).post(`/api/owners/me/team/${UUID}/resend`)).status).toBe(403);
  });
});

describe('PATCH /api/owners/me/team/:userId', () => {
  it('changes a level', async () => {
    service.changeLevel.mockResolvedValue(member({ level: 'owner', role: 'owner_admin' }));

    const res = await request(app()).patch(`/api/owners/me/team/${UUID}`).send({ level: 'owner' });

    expect(res.status).toBe(200);
    expect(service.changeLevel).toHaveBeenCalledWith('account-1', UUID, 'owner', 'user-1');
    expect(res.body.member.level).toBe('owner');
  });

  it('says 409 when that would leave the account without an owner', async () => {
    service.changeLevel.mockRejectedValue(new ConflictError('An account needs at least one owner.'));

    const res = await request(app()).patch(`/api/owners/me/team/${UUID}`).send({ level: 'manager' });

    expect(res.status).toBe(409);
  });

  it('refuses a manager, and a level that does not exist', async () => {
    who.role = 'owner_manager';
    expect((await request(app()).patch(`/api/owners/me/team/${UUID}`).send({ level: 'owner' })).status).toBe(403);

    who.role = 'owner_admin';
    expect((await request(app()).patch(`/api/owners/me/team/${UUID}`).send({ level: 'god' })).status).toBe(400);
    expect(service.changeLevel).not.toHaveBeenCalled();
  });

  it('answers 404 for an id that is not an id', async () => {
    const res = await request(app()).patch('/api/owners/me/team/not-a-uuid').send({ level: 'owner' });

    expect(res.status).toBe(404);
    expect(service.changeLevel).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/owners/me/team/:userId', () => {
  it('removes a login', async () => {
    service.remove.mockResolvedValue(undefined);

    const res = await request(app()).delete(`/api/owners/me/team/${UUID}`);

    expect(res.status).toBe(200);
    expect(service.remove).toHaveBeenCalledWith('account-1', UUID);
    expect(res.body).toEqual({ removed: true });
  });

  it('says 409 for the last owner', async () => {
    service.remove.mockRejectedValue(new ConflictError('An account needs at least one owner.'));

    expect((await request(app()).delete(`/api/owners/me/team/${UUID}`)).status).toBe(409);
  });

  it('refuses a manager', async () => {
    who.role = 'owner_manager';

    expect((await request(app()).delete(`/api/owners/me/team/${UUID}`)).status).toBe(403);
    expect(service.remove).not.toHaveBeenCalled();
  });
});

/**
 * A Manager runs games, but what viewers pay is an Owner's call: a Manager who sends a price or
 * paywall setting is refused, while everything else on the team page still saves.
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- supertest's res.body is typed `any` */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, formatErrorResponse } from '../../lib/errors';
import type { OwnerDirectStreamService } from '../../services/OwnerDirectStreamService';
import { createOwnersDirectStreamsRouter, setOwnerDirectStreamService } from '../owners.direct-streams';

const who = vi.hoisted(() => ({ role: 'owner_manager' as string }));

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
vi.mock('../../lib/prisma', () => ({ prisma: {} }));

const STREAM = {
  id: 'page-1',
  slug: 'tchs',
  title: 'TCHS',
  status: 'active',
  streamUrl: null,
  scheduledStartAt: null,
  paywallEnabled: false,
  priceInCents: 0,
  chatEnabled: true,
  scoreboardEnabled: true,
  listed: true,
  updatedAt: new Date('2026-12-12T00:00:00.000Z'),
  createdAt: new Date('2026-12-12T00:00:00.000Z'),
};

const service = { createStream: vi.fn(), updateStream: vi.fn() };

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/owners', createOwnersDirectStreamsRouter());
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
  who.role = 'owner_manager';
  service.updateStream.mockResolvedValue(STREAM);
  service.createStream.mockResolvedValue(STREAM);
  setOwnerDirectStreamService(service as unknown as OwnerDirectStreamService);
});

describe('PATCH /api/owners/direct-streams/:id', () => {
  it('lets a manager change the title and the start time', async () => {
    const res = await request(app())
      .patch('/api/owners/direct-streams/page-1')
      .send({ title: 'TCHS Varsity', scheduledStartAt: '2026-12-18T01:00:00.000Z' });

    expect(res.status).toBe(200);
    expect(service.updateStream).toHaveBeenCalledTimes(1);
  });

  it.each([[{ priceInCents: 500 }], [{ paywallEnabled: true }], [{ paywallMessage: 'Support the team' }]])(
    'refuses a manager who sends %j, and saves nothing',
    async (body) => {
      const res = await request(app()).patch('/api/owners/direct-streams/page-1').send({ title: 'TCHS', ...body });

      expect(res.status).toBe(403);
      expect(service.updateStream).not.toHaveBeenCalled();
    },
  );

  it('lets an owner set the price', async () => {
    who.role = 'owner_admin';

    const res = await request(app()).patch('/api/owners/direct-streams/page-1').send({ paywallEnabled: true, priceInCents: 500 });

    expect(res.status).toBe(200);
    expect(service.updateStream).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/owners/direct-streams', () => {
  const NEW_PAGE = { slug: 'tchs', title: 'TCHS', adminPassword: 'sideline-pass-1' };

  it('lets a manager create a free team page', async () => {
    const res = await request(app()).post('/api/owners/direct-streams').send(NEW_PAGE);

    expect(res.status).toBe(201);
    expect(service.createStream).toHaveBeenCalledTimes(1);
  });

  it('refuses a manager who creates it with a price', async () => {
    const res = await request(app()).post('/api/owners/direct-streams').send({ ...NEW_PAGE, paywallEnabled: true, priceInCents: 500 });

    expect(res.status).toBe(403);
    expect(service.createStream).not.toHaveBeenCalled();
  });
});

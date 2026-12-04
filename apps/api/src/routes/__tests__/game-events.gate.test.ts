/**
 * Crowd reports (goal, half) follow the same gate as crowd scoring:
 * the coach's reporting switch, and a ticket on a paywalled game.
 * Resolving a report is for the coach or the scorekeeper only.
 */
import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '../../lib/prisma';
import { generateViewerToken } from '../../lib/viewer-jwt';
import { errorHandler } from '../../middleware/errorHandler';
import gameEventsRouter from '../game-events';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    entitlement: { findUnique: vi.fn() },
  },
}));

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as { directStream: { findUnique: Mock }; entitlement: { findUnique: Mock } };

const STREAM = {
  id: 'ds-1',
  slug: 'tchs',
  paywallEnabled: true,
  chatEnabled: true,
  allowViewerScoreEdit: false,
  allowViewerNameEdit: false,
  allowAnonymousScoreEdit: false,
  allowViewerReporting: true,
};

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/direct', gameEventsRouter);
  a.use(errorHandler);
  return a;
}

const viewer = () => generateViewerToken({ viewerId: 'v-1', gameId: 'g-1', slug: 'tchs', displayName: 'Acel P.' });
const report = { eventTypeId: 'goal', team: 'home' };

beforeEach(() => {
  vi.clearAllMocks();
  db.entitlement.findUnique.mockResolvedValue(null);
});

describe('crowd reports', () => {
  it('refuses a report from a viewer who has not paid', async () => {
    db.directStream.findUnique.mockResolvedValue(STREAM);
    const res = await request(app()).post('/api/direct/tchs/events').set('Authorization', `Bearer ${viewer()}`).send(report);
    expect(res.status).toBe(403);
  });

  it('refuses confirming a report without a ticket', async () => {
    db.directStream.findUnique.mockResolvedValue(STREAM);
    const res = await request(app())
      .post('/api/direct/tchs/events/ev-1/confirm')
      .set('Authorization', `Bearer ${viewer()}`)
      .send({});
    expect(res.status).toBe(403);
  });

  it('refuses reports when the coach has reporting off, even on a free game', async () => {
    db.directStream.findUnique.mockResolvedValue({ ...STREAM, paywallEnabled: false, allowViewerReporting: false });
    const res = await request(app()).post('/api/direct/tchs/events').set('Authorization', `Bearer ${viewer()}`).send(report);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/crowd reporting/);
  });

  it('keeps resolving for the coach when no scorekeeper password is set', async () => {
    db.directStream.findUnique.mockResolvedValue({ ...STREAM, scoreboards: [{ producerPassword: null }] });
    const res = await request(app())
      .post('/api/direct/tchs/events/ev-1/resolve')
      .set('Authorization', `Bearer ${viewer()}`)
      .send({ action: 'confirm' });
    expect(res.status).toBe(401);
  });
});

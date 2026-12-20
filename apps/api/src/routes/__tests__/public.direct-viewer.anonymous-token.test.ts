/**
 * Joining with just a name, when the coach allows it: on the team page and on a game page.
 */
import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ensureGameForDirectStream } from '../../lib/ensure-game';
import { prisma } from '../../lib/prisma';
import { verifyViewerToken } from '../../lib/viewer-jwt';
import { errorHandler } from '../../middleware/errorHandler';
import { createDirectViewerRouter, isReservedGuestName } from '../public.direct-viewer';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
    viewerIdentity: { upsert: vi.fn() },
  },
}));

vi.mock('../../lib/ensure-game', () => ({
  ensureGameForDirectStream: vi.fn().mockResolvedValue('game-1'),
}));

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as {
  directStream: { findUnique: Mock };
  directStreamEvent: { findUnique: Mock };
  viewerIdentity: { upsert: Mock };
};

const STREAM = {
  id: 'ds-1',
  title: 'Tigers',
  ownerAccountId: 'o-1',
  scheduledStartAt: null,
  priceInCents: 0,
  allowAnonymousChat: true,
};

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/public', createDirectViewerRouter());
  a.use(errorHandler);
  return a;
}

const join = (path: string, displayName?: string) =>
  request(app())
    .post(`/api/public/direct/${path}/viewer/anonymous-token`)
    .send({ sessionId: 'session-abcd', ...(displayName === undefined ? {} : { displayName }) });

beforeEach(() => {
  vi.clearAllMocks();
  // Only the team page has a row: a game page is `team/game`, never a slug of its own.
  db.directStream.findUnique.mockImplementation(({ where }: { where: { slug: string } }) =>
    Promise.resolve(where.slug === 'tchs' ? STREAM : null),
  );
  db.directStreamEvent.findUnique.mockImplementation(
    ({ where }: { where: { directStreamId_eventSlug: { eventSlug: string } } }) =>
      Promise.resolve(where.directStreamId_eventSlug.eventSlug === 'vs-bears' ? { id: 'ev-1' } : null),
  );
  db.viewerIdentity.upsert.mockResolvedValue({ id: 'viewer-9' });
});

describe('POST /direct/:slug/viewer/anonymous-token', () => {
  it('lets a guest join the team page with a name', async () => {
    const res = await join('tchs', 'Grandma Jo');
    expect(res.status).toBe(200);
    expect(res.body.viewer).toEqual({ id: 'viewer-9', displayName: 'Grandma Jo' });
    expect(verifyViewerToken(res.body.viewerToken as string)).toEqual(
      expect.objectContaining({ slug: 'tchs', gameId: 'game-1', displayName: 'Grandma Jo' }),
    );
  });

  it('lets a guest join a game page with a name', async () => {
    // The page asks as `tchs%2Fvs-bears`; the row to find is the team page `tchs`.
    const res = await join(encodeURIComponent('tchs/vs-bears'), 'Grandma Jo');
    expect(res.status).toBe(200);
    expect(res.body.viewer.displayName).toBe('Grandma Jo');
    expect(verifyViewerToken(res.body.viewerToken as string)).toEqual(
      expect.objectContaining({ slug: 'tchs/vs-bears', gameId: 'game-1' }),
    );
    // The chat's Game row belongs to the team page, never to `team/game`.
    expect(ensureGameForDirectStream).toHaveBeenCalledWith('tchs', expect.objectContaining({ id: 'ds-1' }));
  });

  it('also takes the game page as two path segments', async () => {
    const res = await join('tchs/vs-bears', 'Grandma Jo');
    expect(res.status).toBe(200);
    expect(verifyViewerToken(res.body.viewerToken as string).slug).toBe('tchs/vs-bears');
  });

  it('answers 404 for a game that does not exist', async () => {
    const res = await join(encodeURIComponent('tchs/no-such-game'), 'Grandma Jo');
    expect(res.status).toBe(404);
    expect(db.viewerIdentity.upsert).not.toHaveBeenCalled();
  });

  it('refuses when the coach has not allowed joining with just a name', async () => {
    db.directStream.findUnique.mockResolvedValue({ ...STREAM, allowAnonymousChat: false });
    const res = await join('tchs', 'Grandma Jo');
    expect(res.status).toBe(403);
    expect(db.viewerIdentity.upsert).not.toHaveBeenCalled();
  });

  it('gives a guest who typed no name a guest number', async () => {
    const res = await join('tchs');
    expect(res.status).toBe(200);
    expect(res.body.viewer.displayName).toBe('Guest ABCD');
  });

  it('trims the name', async () => {
    const res = await join('tchs', '  Grandma Jo  ');
    expect(res.body.viewer.displayName).toBe('Grandma Jo');
  });

  it('refuses a name that would read as the coach or as FieldView', async () => {
    for (const name of ['Coach', 'admin', 'Tigers Admin', 'FieldView', 'Field View Support']) {
      const res = await join('tchs', name);
      expect(res.status, name).toBe(400);
      expect(res.body.error?.details?.reason ?? res.body.details?.reason, name).toBe('name_reserved');
    }
    expect(db.viewerIdentity.upsert).not.toHaveBeenCalled();
  });
});

describe('isReservedGuestName', () => {
  it('leaves ordinary names alone', () => {
    for (const name of ['Coach Mike', 'Grandma Jo', 'Adminton', 'Sam Fields', 'Mo']) {
      expect(isReservedGuestName(name), name).toBe(false);
    }
  });
});

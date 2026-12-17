/**
 * One sign-up after paying: the ticket signs the buyer in under the name they gave at checkout.
 */
import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '../../lib/prisma';
import { verifyViewerToken } from '../../lib/viewer-jwt';
import { errorHandler } from '../../middleware/errorHandler';
import { createDirectViewerRouter } from '../public.direct-viewer';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
    entitlement: { findUnique: vi.fn() },
    viewerIdentity: { update: vi.fn() },
    directStreamRegistration: { create: vi.fn() },
  },
}));

vi.mock('../../lib/ensure-game', () => ({
  ensureGameForDirectStream: vi.fn().mockResolvedValue('game-1'),
}));

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as {
  directStream: { findUnique: Mock };
  entitlement: { findUnique: Mock };
  viewerIdentity: { update: Mock };
  directStreamRegistration: { create: Mock };
};

const STREAM = { id: 'ds-1', title: 'Tigers vs Bears', ownerAccountId: 'o-1', scheduledStartAt: null, priceInCents: 100 };
const BUYER = { id: 'viewer-1', email: 'parent@example.com', firstName: 'Acel', lastName: 'Patricio' };

function entitlement(over: Record<string, unknown> = {}, buyer: Record<string, unknown> = BUYER) {
  return {
    status: 'active',
    validTo: new Date(Date.now() + 3_600_000),
    purchase: { directStreamId: 'ds-1', viewer: buyer },
    ...over,
  };
}

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/public', createDirectViewerRouter());
  a.use(errorHandler);
  return a;
}

const signIn = (ticket?: string) => {
  const r = request(app()).post('/api/public/direct/tchs/viewer/from-entitlement');
  return ticket ? r.set('x-fieldview-access', ticket) : r;
};

beforeEach(() => {
  vi.clearAllMocks();
  db.directStream.findUnique.mockResolvedValue(STREAM);
  db.directStreamRegistration.create.mockResolvedValue({});
  db.viewerIdentity.update.mockResolvedValue({});
});

describe('POST /direct/:slug/viewer/from-entitlement', () => {
  it('signs the buyer in under the name they gave at checkout', async () => {
    db.entitlement.findUnique.mockResolvedValue(entitlement());
    const res = await signIn('ticket-1');
    expect(res.status).toBe(200);
    expect(res.body.viewer).toEqual(expect.objectContaining({ id: 'viewer-1', displayName: 'Acel P.' }));
    expect(res.body.gameId).toBe('game-1');
    const claims = verifyViewerToken(res.body.viewerToken as string);
    expect(claims).toEqual(expect.objectContaining({ viewerId: 'viewer-1', slug: 'tchs', displayName: 'Acel P.' }));
    expect(claims.coach).toBeUndefined();
    expect(db.directStreamRegistration.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ directStreamId: 'ds-1', viewerIdentityId: 'viewer-1' }),
    });
  });

  it('works for someone already registered', async () => {
    db.entitlement.findUnique.mockResolvedValue(entitlement());
    db.directStreamRegistration.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 'P2002' }));
    expect((await signIn('ticket-1')).status).toBe(200);
  });

  it('refuses no ticket, an unknown, expired, revoked or other-game ticket', async () => {
    expect((await signIn()).status).toBe(401);

    const bad = [
      null,
      entitlement({ validTo: new Date(Date.now() - 1000) }),
      entitlement({ status: 'revoked' }),
      entitlement({ purchase: { directStreamId: 'ds-other', viewer: BUYER } }),
    ];
    for (const row of bad) {
      db.entitlement.findUnique.mockResolvedValue(row);
      expect((await signIn('ticket-x')).status).toBe(401);
    }
    expect(db.directStreamRegistration.create).not.toHaveBeenCalled();
  });

  it('asks for a name (409) when checkout had none', async () => {
    db.entitlement.findUnique.mockResolvedValue(entitlement({}, { ...BUYER, firstName: null, lastName: null }));
    const res = await signIn('ticket-1');
    expect(res.status).toBe(409);
    expect(res.body.viewerToken).toBeUndefined();
  });

  it('does not sign a buyer in under a name that reads as the coach (409: the page asks for another)', async () => {
    db.entitlement.findUnique.mockResolvedValue(entitlement({}, { ...BUYER, firstName: 'Coach', lastName: '' }));
    const res = await signIn('ticket-1');
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('That name is kept for the coach. Pick another one.');
    expect(res.body.error.details).toEqual({ reason: 'name_reserved' });
    expect(res.body.viewerToken).toBeUndefined();
    expect(db.directStreamRegistration.create).not.toHaveBeenCalled();
  });

  it('signs in a buyer whose own name merely starts with Coach', async () => {
    db.entitlement.findUnique.mockResolvedValue(entitlement({}, { ...BUYER, firstName: 'Coach', lastName: 'Mike' }));
    const res = await signIn('ticket-1');
    expect(res.status).toBe(200);
    expect(res.body.viewer.displayName).toBe('Coach M.');
  });
});

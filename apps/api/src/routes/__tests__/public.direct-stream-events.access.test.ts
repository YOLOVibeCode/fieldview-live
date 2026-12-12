/** A paid game's stream link goes only to someone with a ticket for that game. */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- supertest's res.body is typed `any` */
import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  directStreamEvent: { findFirst: vi.fn() },
  directStream: { findUnique: vi.fn() },
  entitlement: { findUnique: vi.fn() },
}));
vi.mock('../../lib/prisma', () => ({ prisma: db }));

import { createPublicDirectStreamEventsRouter } from '../public.direct-stream-events';

const URL = 'https://cdn.example.com/game.m3u8';

const parent = {
  id: 'ds-1',
  slug: 'tchs',
  streamUrl: null,
  paywallEnabled: false,
  priceInCents: 0,
  chatEnabled: true,
  scoreboardEnabled: true,
  allowAnonymousView: true,
  sport: 'soccer',
};

function game(over: Record<string, unknown> = {}) {
  return {
    id: 'ev-1',
    directStreamId: 'ds-1',
    eventSlug: 'rovers',
    title: 'TCHS vs Rovers',
    streamUrl: URL,
    status: 'active',
    paywallEnabled: true,
    priceInCents: 500,
    directStream: parent,
    ...over,
  };
}

const ticket = (directStreamEventId: string | null) => ({
  status: 'active',
  validTo: new Date('2999-01-01'),
  purchase: { directStreamId: 'ds-1', directStreamEventId },
});

function app(): Express {
  const a = express();
  a.use('/api/public/direct', createPublicDirectStreamEventsRouter());
  return a;
}

const get = (token?: string) => {
  const r = request(app()).get('/api/public/direct/tchs/events/rovers/bootstrap');
  return token ? r.set('x-fieldview-access', token) : r;
};

beforeEach(() => {
  vi.clearAllMocks();
  db.directStreamEvent.findFirst.mockResolvedValue(game());
  db.directStream.findUnique.mockResolvedValue({ id: 'ds-1', slug: 'tchs' });
  db.entitlement.findUnique.mockResolvedValue(null);
});

describe('GET /api/public/direct/:slug/events/:eventSlug/bootstrap', () => {
  it('withholds the stream link of a paid game from someone with no ticket', async () => {
    const res = await get();

    expect(res.body).toMatchObject({ streamUrl: null, streamLocked: true, paywallEnabled: true });
  });

  it('gives it to someone with a ticket for this game', async () => {
    db.entitlement.findUnique.mockResolvedValue(ticket('ev-1'));

    expect((await get('tok')).body).toMatchObject({ streamUrl: URL, streamLocked: false });
  });

  it('withholds it for a ticket bought for another game', async () => {
    db.entitlement.findUnique.mockResolvedValue(ticket('ev-2'));

    expect((await get('tok')).body).toMatchObject({ streamUrl: null, streamLocked: true });
  });

  it('gives it to a free game with no ticket', async () => {
    db.directStreamEvent.findFirst.mockResolvedValue(game({ paywallEnabled: false }));

    expect((await get()).body).toMatchObject({ streamUrl: URL, streamLocked: false });
  });
});

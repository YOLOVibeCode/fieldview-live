/**
 * The coach's announcement and the viewer count are per page: a game page reaches
 * and counts that game's viewers, the team page its own.
 */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemoryChatPubSub, setChatPubSub } from '../../lib/chat-pubsub';
import { prisma } from '../../lib/prisma';
import { errorHandler } from '../../middleware/errorHandler';
import { createDirectRouter } from '../direct';

vi.mock('../../middleware/admin-jwt', () => ({
  validateAdminToken: (req: Request, _res: Response, next: NextFunction) => {
    req.admin = { slug: 'tchs', role: 'admin', via: 'password' };
    next();
  },
}));

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
  },
}));

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as {
  directStream: { findUnique: Mock };
  directStreamEvent: { findUnique: Mock };
};

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/direct', createDirectRouter());
  a.use(errorHandler);
  return a;
}

let pubsub: InMemoryChatPubSub;
const heard: Record<string, string[]> = {};
const listen = (channel: string) => {
  heard[channel] = [];
  pubsub.subscribeBroadcast(channel, (p) => heard[channel].push(p.message));
};

const announce = (page: string, message = 'Kickoff in 5 minutes') =>
  request(app()).post(`/api/direct/${page}/admin-broadcast`).send({ message });

beforeEach(() => {
  vi.clearAllMocks();
  pubsub = new InMemoryChatPubSub();
  setChatPubSub(pubsub);
  db.directStream.findUnique.mockImplementation(({ where }: { where: { slug: string } }) =>
    Promise.resolve(where.slug === 'tchs' ? { id: 'ds-1', gameId: 'game-1' } : null),
  );
  db.directStreamEvent.findUnique.mockImplementation(
    ({ where }: { where: { directStreamId_eventSlug: { eventSlug: string } } }) =>
      Promise.resolve(where.directStreamId_eventSlug.eventSlug === 'vs-bears' ? { id: 'ev-1' } : null),
  );
  listen('game-1');
  listen('game-1:ev-1');
});

describe("the coach's announcement", () => {
  it('reaches the viewers of the game page it was sent from', async () => {
    const res = await announce(encodeURIComponent('tchs/vs-bears'));
    expect(res.status).toBe(200);
    expect(heard['game-1:ev-1']).toEqual(['Kickoff in 5 minutes']);
    expect(heard['game-1']).toEqual([]);
  });

  it('also works with the game page as two path segments', async () => {
    expect((await announce('tchs/vs-bears')).status).toBe(200);
    expect(heard['game-1:ev-1']).toEqual(['Kickoff in 5 minutes']);
  });

  it('reaches the team page from the team page', async () => {
    expect((await announce('tchs')).status).toBe(200);
    expect(heard['game-1']).toEqual(['Kickoff in 5 minutes']);
    expect(heard['game-1:ev-1']).toEqual([]);
  });

  it('says so when the game does not exist', async () => {
    const res = await announce(encodeURIComponent('tchs/no-such-game'));
    expect(res.status).toBe(400);
    expect(heard['game-1']).toEqual([]);
  });

  it('refuses an empty or oversized message', async () => {
    expect((await announce('tchs', '')).status).toBe(400);
    expect((await announce('tchs', 'x'.repeat(241))).status).toBe(400);
  });
});

describe('the viewer count', () => {
  it('counts the people on that page, not the whole team', async () => {
    pubsub.subscribe('game-1', () => undefined);
    pubsub.subscribe('game-1:ev-1', () => undefined);
    pubsub.subscribe('game-1:ev-1', () => undefined);

    const team = await request(app()).get('/api/direct/tchs/viewer-count');
    const game = await request(app()).get(`/api/direct/${encodeURIComponent('tchs/vs-bears')}/viewer-count`);
    expect(team.body).toEqual({ count: 1 });
    expect(game.body).toEqual({ count: 2 });
  });

  it('answers zero for a page that does not exist', async () => {
    const res = await request(app()).get('/api/direct/nowhere/viewer-count');
    expect(res.body).toEqual({ count: 0 });
  });
});

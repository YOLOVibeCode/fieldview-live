import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, formatErrorResponse, NotFoundError } from '../../lib/errors';
import { OwnerGameService } from '../../services/OwnerGameService';
import {
  createOwnersDirectStreamEventsRouter,
  setOwnerGameService,
} from '../owners.direct-stream-events';

vi.mock('../../middleware/auth', () => ({
  requireOwnerAuth: (req: Request & { ownerAccountId?: string }, _res: Response, next: NextFunction) => {
    req.ownerAccountId = 'owner-1';
    next();
  },
  forbidManagerMoneyFields: (
    req: Request & { body?: Record<string, unknown> },
    res: Response,
    next: NextFunction
  ) => {
    const asManager = (req.headers['x-test-role'] as string | undefined) === 'manager';
    const touches = ['paywallEnabled', 'priceInCents', 'paywallMessage'].some((k) => req.body?.[k] !== undefined);
    if (asManager && touches) {
      res.status(403).json({ error: 'owner only' });
      return;
    }
    next();
  },
}));

vi.mock('../../lib/prisma', () => ({ prisma: {} }));

const GAME = {
  id: 'game-1',
  directStreamId: 'page-1',
  eventSlug: '20261122-fc-storm',
  title: 'Sting vs FC Storm',
  scheduledStartAt: new Date('2026-11-22T16:00:00.000Z'),
  status: 'active',
  scoreboardHomeTeam: 'Sting',
  scoreboardAwayTeam: 'FC Storm',
};

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/owners', createOwnersDirectStreamEventsRouter());
  a.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json(formatErrorResponse(err));
    }
    throw err;
  });
  return a;
}

describe('owner games under a team page', () => {
  const games = {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    archive: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    setOwnerGameService(games as unknown as OwnerGameService);
  });

  it('lists games', async () => {
    games.list.mockResolvedValue([GAME]);
    const res = await request(app()).get('/api/owners/direct-streams/page-1/games');
    expect(res.status).toBe(200);
    expect(res.body.games).toHaveLength(1);
    expect(games.list).toHaveBeenCalledWith('page-1', 'owner-1');
  });

  it('creates a game from opponent, kickoff, and home', async () => {
    games.create.mockResolvedValue(GAME);
    const res = await request(app())
      .post('/api/owners/direct-streams/page-1/games')
      .send({
        opponent: 'FC Storm',
        startsAt: '2026-11-22T16:00:00.000Z',
        home: true,
      });
    expect(res.status).toBe(201);
    expect(res.body.game.eventSlug).toBe('20261122-fc-storm');
    expect(games.create).toHaveBeenCalledWith(
      'page-1',
      'owner-1',
      expect.objectContaining({
        opponent: 'FC Storm',
        home: true,
      })
    );
  });

  it('rejects a create without an opponent', async () => {
    const res = await request(app())
      .post('/api/owners/direct-streams/page-1/games')
      .send({ startsAt: '2026-11-22T16:00:00.000Z', home: true });
    expect(res.status).toBe(400);
    expect(games.create).not.toHaveBeenCalled();
  });

  it('archives a game', async () => {
    games.archive.mockResolvedValue({ ...GAME, status: 'archived' });
    const res = await request(app()).post(
      '/api/owners/direct-streams/page-1/games/game-1/archive'
    );
    expect(res.status).toBe(200);
    expect(games.archive).toHaveBeenCalledWith('page-1', 'game-1', 'owner-1');
  });

  it('returns 404 when the team page is not theirs', async () => {
    games.create.mockRejectedValue(new NotFoundError('Team page not found'));
    const res = await request(app())
      .post('/api/owners/direct-streams/page-1/games')
      .send({
        opponent: 'FC Storm',
        startsAt: '2026-11-22T16:00:00.000Z',
        home: true,
      });
    expect(res.status).toBe(404);
  });

  it('refuses a manager who sets a price on a game', async () => {
    const res = await request(app())
      .post('/api/owners/direct-streams/page-1/games')
      .set('x-test-role', 'manager')
      .send({ opponent: 'FC Storm', startsAt: '2026-11-22T16:00:00.000Z', home: true, paywallEnabled: true, priceInCents: 500 });
    expect(res.status).toBe(403);
    expect(games.create).not.toHaveBeenCalled();
  });

  it('refuses a manager who changes the price on a game', async () => {
    const res = await request(app())
      .patch('/api/owners/direct-streams/page-1/games/game-1')
      .set('x-test-role', 'manager')
      .send({ priceInCents: 500 });
    expect(res.status).toBe(403);
    expect(games.update).not.toHaveBeenCalled();
  });

  it('lets a manager add a game with no money fields', async () => {
    games.create.mockResolvedValue(GAME);
    const res = await request(app())
      .post('/api/owners/direct-streams/page-1/games')
      .set('x-test-role', 'manager')
      .send({ opponent: 'FC Storm', startsAt: '2026-11-22T16:00:00.000Z', home: true });
    expect(res.status).toBe(201);
  });

  it('passes an owner’s price through', async () => {
    games.create.mockResolvedValue(GAME);
    const res = await request(app())
      .post('/api/owners/direct-streams/page-1/games')
      .send({ opponent: 'FC Storm', startsAt: '2026-11-22T16:00:00.000Z', home: true, paywallEnabled: true, priceInCents: 500 });
    expect(res.status).toBe(201);
    expect(games.create).toHaveBeenCalledWith('page-1', 'owner-1', expect.objectContaining({ paywallEnabled: true, priceInCents: 500 }));
  });

  it('rejects a paid game under $1', async () => {
    const res = await request(app())
      .post('/api/owners/direct-streams/page-1/games')
      .send({ opponent: 'FC Storm', startsAt: '2026-11-22T16:00:00.000Z', home: true, paywallEnabled: true, priceInCents: 50 });
    expect(res.status).toBe(400);
  });
});

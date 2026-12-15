/** GET /api/public/direct/:slug/games: the schedule a parent sees on the team page. */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- supertest's res.body is typed `any` */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, BadRequestError, formatErrorResponse, NotFoundError } from '../../lib/errors';
import { listTeamGames } from '../../lib/team-schedule';
import { createPublicDirectStreamEventsRouter } from '../public.direct-stream-events';

vi.mock('../../lib/prisma', () => ({ prisma: {} }));
vi.mock('../../lib/team-schedule', () => ({ listTeamGames: vi.fn() }));

const list = vi.mocked(listTeamGames);

function app(): Express {
  const a = express();
  a.use('/api/public/direct', createPublicDirectStreamEventsRouter());
  a.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) return res.status(err.statusCode).json(formatErrorResponse(err));
    throw err;
  });
  return a;
}

beforeEach(() => {
  vi.clearAllMocks();
  list.mockResolvedValue({ games: [], nextCursor: null, seasonPass: null });
});

describe('GET /api/public/direct/:slug/games', () => {
  it('needs no sign-in and defaults to the upcoming games', async () => {
    const res = await request(app()).get('/api/public/direct/tchs/games');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ games: [], nextCursor: null, seasonPass: null });
    expect(list).toHaveBeenCalledWith(expect.anything(), 'tchs', expect.objectContaining({ section: 'upcoming' }));
  });

  it('passes the section, cursor and page size through', async () => {
    await request(app()).get('/api/public/direct/tchs/games?section=past&cursor=abc&limit=20');

    expect(list).toHaveBeenCalledWith(
      expect.anything(),
      'tchs',
      expect.objectContaining({ section: 'past', cursor: 'abc', limit: 20 }),
    );
  });

  it.each(['sideways', ''])('refuses the section %j', async (section) => {
    const res = await request(app()).get(`/api/public/direct/tchs/games?section=${section}`);

    expect(res.status).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });

  it('refuses a page size that is not a number', async () => {
    const res = await request(app()).get('/api/public/direct/tchs/games?limit=lots');

    expect(res.status).toBe(400);
  });

  it('answers 404 for an unknown team page', async () => {
    list.mockRejectedValue(new NotFoundError('Team page not found'));

    const res = await request(app()).get('/api/public/direct/nope/games');

    expect(res.status).toBe(404);
  });

  it('answers 400 for a cursor the schedule rejects', async () => {
    list.mockRejectedValue(new BadRequestError('That cursor is not valid'));

    const res = await request(app()).get('/api/public/direct/tchs/games?cursor=bad');

    expect(res.status).toBe(400);
  });

  it('lets a browser keep the answer for a few seconds', async () => {
    const res = await request(app()).get('/api/public/direct/tchs/games');

    expect(res.headers['cache-control']).toMatch(/max-age=\d+/);
  });
});

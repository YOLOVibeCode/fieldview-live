/**
 * A coach's admin JWT is issued for the team page. Game pages must accept it.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';

import { generateAdminJwt } from '../../lib/admin-jwt';
import { prisma } from '../../lib/prisma';
import { errorHandler } from '../../middleware/errorHandler';
import scoreboardRouter from '../scoreboard';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
    gameScoreboard: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  },
}));

const PARENT = 'stingquinn';
const EVENT = '20261122-fc-storm';
const GAME_SLUG = `${PARENT}/${EVENT}`;

function board() {
  return {
    id: 'sb-1',
    directStreamId: 'ds-1',
    directStreamEventId: 'evt-1',
    homeTeamName: 'Home',
    awayTeamName: 'Away',
    homeJerseyColor: '#003366',
    awayJerseyColor: '#CC0000',
    homeScore: 0,
    awayScore: 0,
    clockMode: 'stopped',
    clockSeconds: 0,
    clockStartedAt: null,
    isVisible: true,
    position: 'top',
    producerPassword: 'hashed-producer',
    period: 1,
    periodDetail: null,
    lastEditedBy: null,
    lastEditedAt: null,
  };
}

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/direct', scoreboardRouter);
  a.use(errorHandler);
  return a;
}

const dsFindUnique = prisma.directStream.findUnique as unknown as ReturnType<typeof vi.fn>;
const eventFindUnique = prisma.directStreamEvent.findUnique as unknown as ReturnType<typeof vi.fn>;
const sbFindFirst = prisma.gameScoreboard.findFirst as unknown as ReturnType<typeof vi.fn>;
const sbUpdate = prisma.gameScoreboard.update as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  const scoreboard = board();
  dsFindUnique.mockResolvedValue({
    id: 'ds-1',
    slug: PARENT,
    sport: 'soccer',
    scoreboardHomeTeam: 'Sting',
    scoreboardAwayTeam: 'Storm',
    scoreboard,
  });
  eventFindUnique.mockResolvedValue({
    id: 'evt-1',
    eventSlug: EVENT,
    scoreboardHomeTeam: 'Sting',
    scoreboardAwayTeam: 'Storm',
  });
  sbFindFirst.mockResolvedValue(scoreboard);
  sbUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    ...scoreboard,
    ...data,
  }));
});

describe('POST /api/direct/:slug/scoreboard admin JWT on a game page', () => {
  it('accepts a team-page admin token on the game page', async () => {
    const token = generateAdminJwt({ slug: PARENT, role: 'admin' });

    const res = await request(app())
      .post(`/api/direct/${encodeURIComponent(GAME_SLUG)}/scoreboard`)
      .set('Authorization', `Bearer ${token}`)
      .send({ homeTeamName: 'Sting WTX', awayTeamName: 'FC Storm' });

    expect(res.status).toBe(200);
    expect(res.body.homeTeamName).toBe('Sting WTX');
    expect(res.body.awayTeamName).toBe('FC Storm');
    expect(sbUpdate).toHaveBeenCalled();
  });

  it('rejects a token for a different team when a producer password is set', async () => {
    const token = generateAdminJwt({ slug: 'other-team', role: 'admin' });

    const res = await request(app())
      .post(`/api/direct/${encodeURIComponent(GAME_SLUG)}/scoreboard`)
      .set('Authorization', `Bearer ${token}`)
      .send({ homeTeamName: 'Sting WTX' });

    expect(res.status).toBe(401);
    expect(sbUpdate).not.toHaveBeenCalled();
  });
});

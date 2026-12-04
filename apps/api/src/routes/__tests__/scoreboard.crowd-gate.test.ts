/**
 * Crowd scoring on a paid game: only the coach, or a signed-in viewer who paid,
 * may change the score, half or clock, and only when the coach allows it.
 * Clock reset is coach-only. Every change is logged with who made it and sent live.
 */
import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { generateAdminJwt } from '../../lib/admin-jwt';
import { prisma } from '../../lib/prisma';
import { getScoreboardChangePubSub } from '../../lib/scoreboard-change-pubsub';
import { generateViewerToken } from '../../lib/viewer-jwt';
import { errorHandler } from '../../middleware/errorHandler';
import scoreboardRouter from '../scoreboard';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
    gameScoreboard: { update: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    scoreboardChange: { create: vi.fn() },
    entitlement: { findUnique: vi.fn() },
  },
}));

const SLUG = 'tchs';
const PAID_TOKEN = 'ticket-123';

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as {
  directStream: { findUnique: Mock };
  gameScoreboard: { update: Mock; findFirst: Mock };
  scoreboardChange: { create: Mock };
  entitlement: { findUnique: Mock };
};

function board() {
  return {
    id: 'sb-1',
    directStreamId: 'ds-1',
    directStreamEventId: null,
    homeTeamName: 'Tigers',
    awayTeamName: 'Bears',
    homeJerseyColor: '#003366',
    awayJerseyColor: '#CC0000',
    homeHighlightColor: null,
    awayHighlightColor: null,
    homeScore: 1,
    awayScore: 0,
    clockMode: 'running',
    clockSeconds: 600,
    clockStartedAt: new Date(),
    isVisible: true,
    position: 'top',
    producerPassword: null,
    period: 1,
    periodDetail: null,
    lastEditedBy: null,
    lastEditedAt: null,
  };
}

function stream(over: Record<string, unknown> = {}) {
  return {
    id: 'ds-1',
    slug: SLUG,
    sport: 'soccer',
    paywallEnabled: true,
    chatEnabled: true,
    allowViewerScoreEdit: true,
    allowViewerNameEdit: true,
    allowAnonymousScoreEdit: false,
    ...over,
  };
}

function setup(streamOver: Record<string, unknown> = {}) {
  const sb = board();
  db.directStream.findUnique.mockResolvedValue(stream(streamOver));
  db.gameScoreboard.findFirst.mockResolvedValue(sb);
  db.gameScoreboard.update.mockImplementation(({ data }: { data: object }) => Promise.resolve({ ...sb, ...data }));
  db.scoreboardChange.create.mockImplementation(({ data }: { data: object }) =>
    Promise.resolve({ id: 'chg-1', ...data, createdAt: new Date('2026-12-04T19:00:00.000Z') }),
  );
  db.entitlement.findUnique.mockImplementation(({ where }: { where: { tokenId: string } }) =>
    Promise.resolve(
      where.tokenId === PAID_TOKEN
        ? { status: 'active', validTo: new Date(Date.now() + 3_600_000), purchase: { directStreamId: 'ds-1' } }
        : null,
    ),
  );
  return sb;
}

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/direct', scoreboardRouter);
  a.use(errorHandler);
  return a;
}

const viewer = (over: Partial<{ slug: string; coach: boolean }> = {}) =>
  generateViewerToken({ viewerId: 'viewer-1', gameId: 'game-1', slug: SLUG, displayName: 'Acel P.', ...over });
const coachJwt = () => generateAdminJwt({ slug: SLUG, role: 'admin' });

const crowdWrites: Array<[string, string, Record<string, unknown>]> = [
  ['score', '/scoreboard/viewer-update', { field: 'homeScore', value: 2 }],
  ['half', '/scoreboard/viewer-update', { field: 'period', value: 2 }],
  ['clock set', '/scoreboard/clock/set', { clockSeconds: 300 }],
  ['clock start', '/scoreboard/clock/start', {}],
  ['clock pause', '/scoreboard/clock/pause', {}],
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('crowd scoring on a paywalled game', () => {
  it.each(crowdWrites)('refuses a signed-in viewer who has not paid: %s', async (_name, path, body) => {
    setup();
    const res = await request(app())
      .post(`/api/direct/${SLUG}${path}`)
      .set('Authorization', `Bearer ${viewer()}`)
      .send(body);
    expect(res.status).toBe(403);
    expect(db.gameScoreboard.update).not.toHaveBeenCalled();
  });

  it.each(crowdWrites)('lets a paid viewer do it and logs their name: %s', async (_name, path, body) => {
    setup();
    const res = await request(app())
      .post(`/api/direct/${SLUG}${path}`)
      .set('Authorization', `Bearer ${viewer()}`)
      .set('x-fieldview-access', PAID_TOKEN)
      .send(body);
    expect(res.status).toBe(200);
    expect(db.gameScoreboard.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ lastEditedBy: 'Acel P.' }) }),
    );
    expect(db.scoreboardChange.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ editedBy: 'Acel P.', viewerIdentityId: 'viewer-1' }),
    });
  });

  it('refuses a forged or wrong-game viewer token with 401', async () => {
    setup();
    for (const token of ['not-a-jwt', viewer({ slug: 'other-school' })]) {
      const res = await request(app())
        .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
        .set('x-fieldview-access', PAID_TOKEN)
        .send({ viewerToken: token, field: 'homeScore', value: 5 });
      expect(res.status).toBe(401);
    }
    expect(db.gameScoreboard.update).not.toHaveBeenCalled();
  });

  it('refuses a paid viewer when the coach has crowd scoring off', async () => {
    setup({ allowViewerScoreEdit: false });
    const res = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/clock/pause`)
      .set('Authorization', `Bearer ${viewer()}`)
      .set('x-fieldview-access', PAID_TOKEN)
      .send({});
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/crowd scoring/);
  });

  it('keeps team names behind their own switch', async () => {
    setup({ allowViewerNameEdit: false });
    const res = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .set('Authorization', `Bearer ${viewer()}`)
      .set('x-fieldview-access', PAID_TOKEN)
      .send({ field: 'homeTeamName', value: 'Lions' });
    expect(res.status).toBe(403);
  });

  it('lets an event turn crowd scoring off for one game', async () => {
    setup();
    (prisma as unknown as { directStreamEvent: { findUnique: Mock } }).directStreamEvent.findUnique.mockResolvedValue({
      id: 'ev-1',
      eventSlug: 'final',
      allowViewerScoreEdit: false,
      allowViewerNameEdit: null,
      chatEnabled: null,
      paywallEnabled: null,
    });
    const res = await request(app())
      .post(`/api/direct/${SLUG}%2Ffinal/scoreboard/viewer-update`)
      .set('Authorization', `Bearer ${viewer()}`)
      .set('x-fieldview-access', PAID_TOKEN)
      .send({ field: 'homeScore', value: 3 });
    expect(res.status).toBe(403);
  });

  it('keeps clock reset for the coach', async () => {
    setup();
    const crowd = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/clock/reset`)
      .set('Authorization', `Bearer ${viewer()}`)
      .set('x-fieldview-access', PAID_TOKEN)
      .send({});
    expect(crowd.status).toBe(401);
    expect(db.gameScoreboard.update).not.toHaveBeenCalled();

    const coach = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/clock/reset`)
      .set('Authorization', `Bearer ${coachJwt()}`)
      .send({});
    expect(coach.status).toBe(200);
    expect(db.scoreboardChange.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ field: 'clock_reset', editedBy: 'Coach' }),
    });
  });

  it('keeps the full board edit for the coach, and ignores a claimed editor name', async () => {
    setup({ paywallEnabled: false });
    const crowd = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard`)
      .set('Authorization', `Bearer ${viewer()}`)
      .send({ homeScore: 9 });
    expect(crowd.status).toBe(401);

    const coach = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard`)
      .set('Authorization', `Bearer ${coachJwt()}`)
      .send({ homeScore: 2, lastEditedBy: 'Somebody Else' });
    expect(coach.status).toBe(200);
    expect(db.gameScoreboard.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ homeScore: 2, lastEditedBy: 'Coach' }) }),
    );
    expect(db.scoreboardChange.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ field: 'homeScore', fromValue: '1', toValue: '2', editedBy: 'Coach' }),
    });
  });

  it("lets the coach's own viewer token through without a ticket", async () => {
    setup();
    const res = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .send({ viewerToken: viewer({ coach: true }), field: 'awayScore', value: 1 });
    expect(res.status).toBe(200);
  });

  it('logs a half change with both half names', async () => {
    setup();
    const res = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .set('Authorization', `Bearer ${viewer()}`)
      .set('x-fieldview-access', PAID_TOKEN)
      .send({ field: 'period', value: 2 });
    expect(res.status).toBe(200);
    expect(res.body.periodLabel).toBe('2nd Half');
    expect(db.scoreboardChange.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ field: 'period', fromValue: '1st Half', toValue: '2nd Half', periodLabel: '2nd Half' }),
    });
  });

  it('sends each change live to everyone watching the board', async () => {
    setup();
    const seen: unknown[] = [];
    const stop = getScoreboardChangePubSub().subscribe(SLUG, (change) => seen.push(change));
    await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .set('Authorization', `Bearer ${viewer()}`)
      .set('x-fieldview-access', PAID_TOKEN)
      .send({ field: 'homeScore', value: 2 });
    stop();
    expect(seen).toEqual([
      expect.objectContaining({ id: 'chg-1', field: 'homeScore', toValue: '2', editedBy: 'Acel P.' }),
    ]);
  });
});

describe('crowd scoring on a free game', () => {
  it('lets a signed-in viewer change the score without a ticket', async () => {
    setup({ paywallEnabled: false });
    const res = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .set('Authorization', `Bearer ${viewer()}`)
      .send({ field: 'homeScore', value: 2 });
    expect(res.status).toBe(200);
  });

  it('lets a guest change the score only when the coach allows guests', async () => {
    setup({ paywallEnabled: false });
    const refused = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .send({ field: 'homeScore', value: 2 });
    expect(refused.status).toBe(401);

    setup({ paywallEnabled: false, allowAnonymousScoreEdit: true });
    const allowed = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .send({ field: 'homeScore', value: 2 });
    expect(allowed.status).toBe(200);
    expect(db.scoreboardChange.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ editedBy: 'Guest', viewerIdentityId: null }),
    });
  });

  it('still needs a ticket for a guest on a paywalled game', async () => {
    setup({ allowAnonymousScoreEdit: true });
    const res = await request(app())
      .post(`/api/direct/${SLUG}/scoreboard/viewer-update`)
      .send({ field: 'homeScore', value: 2 });
    expect(res.status).toBe(403);
  });
});

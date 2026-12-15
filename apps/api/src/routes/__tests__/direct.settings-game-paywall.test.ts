/**
 * Settings saved from a game page (`parent/event`): the game's price, paywall and message belong to
 * the game. Saving from a game page must never change the team page's paywall.
 */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError, formatErrorResponse } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { createDirectRouter } from '../direct';

vi.mock('../../middleware/admin-jwt', () => ({
  validateAdminToken: (req: Request, _res: Response, next: NextFunction) => {
    const via = req.headers['x-test-admin-via'] === 'owner' ? 'owner' : 'password';
    req.admin = {
      slug: 'tchs',
      role: 'admin',
      via,
      ...(via === 'owner' ? { ownerEmail: 'coach@example.com' } : {}),
    };
    next();
  },
}));

vi.mock('../../lib/owner-login', () => ({
  findOwnerLogin: vi.fn(() =>
    Promise.resolve({ id: 'u-1', ownerAccountId: 'owner-1', role: 'owner_admin', status: 'active' })
  ),
}));

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn(), update: vi.fn() },
    directStreamEvent: { findUnique: vi.fn(), update: vi.fn() },
    gameScoreboard: { updateMany: vi.fn() },
    ownerAccount: { findUnique: vi.fn() },
  },
}));

const dsFindUnique = vi.mocked(prisma.directStream.findUnique);
const dsUpdate = vi.mocked(prisma.directStream.update);
const evFindUnique = vi.mocked(prisma.directStreamEvent.findUnique);
const evUpdate = vi.mocked(prisma.directStreamEvent.update);
const ownerFindUnique = vi.mocked(prisma.ownerAccount.findUnique);

const TEAM = {
  id: 'ds-1',
  slug: 'tchs',
  ownerAccountId: 'owner-1',
  paywallEnabled: false,
  priceInCents: 0,
  paywallMessage: 'Team message',
  allowSavePayment: false,
  streamUrl: null,
  chatEnabled: true,
  scoreboardEnabled: true,
  sport: 'soccer',
};

const GAME = {
  id: 'ev-1',
  directStreamId: 'ds-1',
  eventSlug: 'game-1',
  streamUrl: null,
  chatEnabled: null,
  scoreboardEnabled: null,
  scheduledStartAt: null,
  paywallEnabled: true as boolean | null,
  priceInCents: 500 as number | null,
  paywallMessage: null as string | null,
};

const connected = { marketplaceSellerKey: 'seller-1', paymentsConnectedAt: new Date('2026-12-01T00:00:00Z') };

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/direct', createDirectRouter());
  a.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json(formatErrorResponse(err));
    }
    return res.status(500).json({ error: { code: 'UNEXPECTED', message: String(err) } });
  });
  return a;
}

function saveFromGame(body: Record<string, unknown>, via: 'owner' | 'password' = 'owner') {
  return request(app())
    .post('/api/direct/tchs%2Fgame-1/settings')
    .set('x-test-admin-via', via)
    .send(body);
}

/** Every field the team page was asked to change. */
function teamWrites(): Record<string, unknown> {
  return Object.assign({}, ...dsUpdate.mock.calls.map(([arg]) => (arg as { data: Record<string, unknown> }).data)) as Record<string, unknown>;
}

function gameWrites(): Record<string, unknown> {
  return Object.assign({}, ...evUpdate.mock.calls.map(([arg]) => (arg as { data: Record<string, unknown> }).data)) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  dsFindUnique.mockResolvedValue(TEAM as never);
  evFindUnique.mockResolvedValue(GAME as never);
  dsUpdate.mockImplementation((({ data }: { data: Record<string, unknown> }) =>
    Promise.resolve({ ...TEAM, ...data })) as never);
  evUpdate.mockImplementation((({ data }: { data: Record<string, unknown> }) =>
    Promise.resolve({ ...GAME, ...data })) as never);
  ownerFindUnique.mockResolvedValue(connected as never);
});

describe('POST /api/direct/:parent/:game/settings — the paywall belongs to the game', () => {
  it('saving other settings from a paid game leaves the team page paywall alone', async () => {
    // What the admin panel sends back: the game's own price as shown, plus a changed setting.
    const res = await saveFromGame({
      chatEnabled: false,
      paywallEnabled: true,
      priceInCents: 500,
      paywallMessage: 'Team message',
    });

    expect(res.status).toBe(200);
    for (const field of ['paywallEnabled', 'priceInCents', 'paywallMessage']) {
      expect(teamWrites()).not.toHaveProperty(field);
      expect(gameWrites()).not.toHaveProperty(field);
    }
    expect(gameWrites()).toMatchObject({ chatEnabled: false });
    expect(res.body.settings).toMatchObject({ paywallEnabled: true, priceInCents: 500, paywallMessage: 'Team message' });
  });

  it('a password admin saving from a game page does not overwrite the team message', async () => {
    const res = await saveFromGame(
      { chatEnabled: true, paywallEnabled: true, priceInCents: 500, paywallMessage: 'Team message' },
      'password'
    );

    expect(res.status).toBe(200);
    expect(teamWrites()).not.toHaveProperty('paywallMessage');
  });

  it('a new price from a game page goes to the game', async () => {
    const res = await saveFromGame({ paywallEnabled: true, priceInCents: 800 });

    expect(res.status).toBe(200);
    expect(gameWrites()).toMatchObject({ priceInCents: 800 });
    expect(teamWrites()).not.toHaveProperty('priceInCents');
    expect(res.body.settings).toMatchObject({ paywallEnabled: true, priceInCents: 800 });
  });

  it('making a paid game free from its page changes only the game', async () => {
    const res = await saveFromGame({ paywallEnabled: false, priceInCents: 500 });

    expect(res.status).toBe(200);
    expect(gameWrites()).toMatchObject({ paywallEnabled: false });
    expect(gameWrites()).not.toHaveProperty('priceInCents');
    expect(teamWrites()).not.toHaveProperty('paywallEnabled');
  });

  it('turning the paywall on for a game that follows a free team page sets the game price', async () => {
    evFindUnique.mockResolvedValue({ ...GAME, paywallEnabled: null, priceInCents: null } as never);

    const res = await saveFromGame({ paywallEnabled: true, priceInCents: 300 });

    expect(res.status).toBe(200);
    expect(gameWrites()).toMatchObject({ paywallEnabled: true, priceInCents: 300 });
    expect(teamWrites()).not.toHaveProperty('paywallEnabled');
  });

  it('a new message from a game page goes to the game', async () => {
    const res = await saveFromGame({ paywallMessage: 'Senior night' }, 'password');

    expect(res.status).toBe(200);
    expect(gameWrites()).toMatchObject({ paywallMessage: 'Senior night' });
    expect(teamWrites()).not.toHaveProperty('paywallMessage');
  });

  it('a password admin may not change a game price', async () => {
    const res = await saveFromGame({ paywallEnabled: true, priceInCents: 900 }, 'password');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('OWNER_LOGIN_REQUIRED');
    expect(evUpdate).not.toHaveBeenCalled();
    expect(dsUpdate).not.toHaveBeenCalled();
  });

  it('making a game paid still needs payouts connected', async () => {
    ownerFindUnique.mockResolvedValue({ marketplaceSellerKey: null, paymentsConnectedAt: null } as never);
    evFindUnique.mockResolvedValue({ ...GAME, paywallEnabled: null, priceInCents: null } as never);

    const res = await saveFromGame({ paywallEnabled: true, priceInCents: 300 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PAYMENTS_NOT_CONNECTED');
    expect(evUpdate).not.toHaveBeenCalled();
  });

  it('saving from the team page still writes the team paywall', async () => {
    const res = await request(app())
      .post('/api/direct/tchs/settings')
      .set('x-test-admin-via', 'owner')
      .send({ paywallEnabled: true, priceInCents: 700 });

    expect(res.status).toBe(200);
    expect(teamWrites()).toMatchObject({ paywallEnabled: true, priceInCents: 700 });
    expect(evUpdate).not.toHaveBeenCalled();
  });
});

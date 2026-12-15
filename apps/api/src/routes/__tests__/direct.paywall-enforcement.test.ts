/**
 * Paywall enforcement regression tests.
 *
 * Proves the server NEVER hands the playable streamUrl / muxPlaybackId to a
 * caller without proof of payment. Proof is the entitlement token (sent as the
 * x-fieldview-access header) or the stream admin's JWT. An email or viewerId in
 * the query string proves nothing and must never unlock a stream.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';
import { createDirectRouter } from '../direct';
import { prisma } from '../../lib/prisma';
import { setEmailProvider } from '../../lib/email/index';
import { generateAdminJwt } from '../../lib/admin-jwt';

vi.mock('../../lib/prisma', () => ({
    prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
    viewerIdentity: { findUnique: vi.fn(), findMany: vi.fn() },
    entitlement: { findFirst: vi.fn(), findUnique: vi.fn() },
    ownerAccount: { findUnique: vi.fn() },
  },
}));

const createDirectStreamCheckout = vi.fn<unknown[], Promise<{ purchaseId: string; checkoutUrl: string }>>();
vi.mock('../../services/PaymentService', () => ({
  PaymentService: vi.fn().mockImplementation(() => ({
    createDirectStreamCheckout: (...args: unknown[]) => createDirectStreamCheckout(...args),
  })),
}));

const MUX_URL = 'https://stream.mux.com/abc123playbackid.m3u8';
const EVENT_URL = 'https://cdn.example.com/event-1.m3u8';

function paywalledStream(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ds-paid',
    slug: 'paid-stream',
    status: 'active',
    gameId: 'game-1',
    ownerAccountId: 'owner-1',
    paywallEnabled: true,
    priceInCents: 4999,
    streamUrl: MUX_URL,
    chatEnabled: true,
    title: 'Paid Stream',
    game: {
      streamSource: { type: 'mux_managed', muxPlaybackId: 'abc123playbackid', protectionLevel: 'moderate' },
    },
    ...overrides,
  };
}

function validEntitlement(over: Record<string, unknown> = {}) {
  return {
    status: 'active',
    validTo: new Date('2999-01-01'),
    purchase: { directStreamId: 'ds-paid' },
    ...over,
  };
}

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/direct', createDirectRouter());
  return a;
}

const dsFindUnique = prisma.directStream.findUnique as unknown as ReturnType<typeof vi.fn>;
const eventFindUnique = prisma.directStreamEvent.findUnique as unknown as ReturnType<typeof vi.fn>;
const viewerFindUnique = prisma.viewerIdentity.findUnique as unknown as ReturnType<typeof vi.fn>;
const viewerFindMany = prisma.viewerIdentity.findMany as unknown as ReturnType<typeof vi.fn>;
const entFindFirst = prisma.entitlement.findFirst as unknown as ReturnType<typeof vi.fn>;
const entFindUnique = prisma.entitlement.findUnique as unknown as ReturnType<typeof vi.fn>;
const ownerFindUnique = prisma.ownerAccount.findUnique as unknown as ReturnType<typeof vi.fn>;
const sendEmail = vi.fn();

const unreadyOwner = {
  marketplaceSellerKey: null,
  paymentsConnectedAt: null,
};

const storeReadyOwner = {
  marketplaceSellerKey: 'owner-1',
  paymentsConnectedAt: new Date(),
};

beforeEach(() => {
  vi.clearAllMocks();
  ownerFindUnique.mockResolvedValue(unreadyOwner);
  entFindUnique.mockResolvedValue(null);
  sendEmail.mockResolvedValue(undefined);
  setEmailProvider({ sendEmail });
});

describe('GET /api/direct/:slug/bootstrap — paywall URL gating', () => {
  it('withholds streamUrl AND muxPlaybackId from an anonymous caller on a paywalled stream', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());

    const res = await request(app()).get('/api/direct/paid-stream/bootstrap');

    expect(res.status).toBe(200);
    expect(res.body.paywallEnabled).toBe(true);
    expect(res.body.streamLocked).toBe(true);
    expect(res.body.streamUrl).toBeNull();
    expect(res.body.muxPlaybackId).toBeNull();
  });

  it('returns the streamUrl for a FREE (non-paywalled) stream', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream({ paywallEnabled: false }));

    const res = await request(app()).get('/api/direct/paid-stream/bootstrap');

    expect(res.status).toBe(200);
    expect(res.body.streamLocked).toBe(false);
    expect(res.body.streamUrl).toBe(MUX_URL);
  });

  it('returns the streamUrl for a valid access token', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    entFindUnique.mockResolvedValue(validEntitlement());

    const res = await request(app())
      .get('/api/direct/paid-stream/bootstrap')
      .set('x-fieldview-access', 'tok-1');

    expect(res.status).toBe(200);
    expect(res.body.streamLocked).toBe(false);
    expect(res.body.streamUrl).toBe(MUX_URL);
    expect(res.body.muxPlaybackId).toBe('abc123playbackid');
  });

  it('returns the streamUrl for the stream admin', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    const adminJwt = generateAdminJwt({ slug: 'paid-stream', role: 'admin' });

    const res = await request(app())
      .get('/api/direct/paid-stream/bootstrap')
      .set('Authorization', `Bearer ${adminJwt}`);

    expect(res.status).toBe(200);
    expect(res.body.streamLocked).toBe(false);
    expect(res.body.streamUrl).toBe(MUX_URL);
  });

  it('does NOT unlock for an email or viewerId in the query string, even one that paid', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindUnique.mockResolvedValue({ id: 'viewer-1' });
    entFindFirst.mockResolvedValue({ id: 'ent-1' });

    const res = await request(app()).get('/api/direct/paid-stream/bootstrap?viewerId=viewer-1&email=paid@example.com');

    expect(res.status).toBe(200);
    expect(res.body.streamLocked).toBe(true);
    expect(res.body.streamUrl).toBeNull();
    expect(res.body.muxPlaybackId).toBeNull();
  });

  it('withholds the streamUrl for a token bought for another stream', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    entFindUnique.mockResolvedValue(validEntitlement({ purchase: { directStreamId: 'ds-other' } }));

    const res = await request(app())
      .get('/api/direct/paid-stream/bootstrap')
      .set('x-fieldview-access', 'tok-other');

    expect(res.body.streamLocked).toBe(true);
    expect(res.body.streamUrl).toBeNull();
  });

  it('returns paymentsReady true when paywall is off', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream({ paywallEnabled: false }));

    const res = await request(app()).get('/api/direct/paid-stream/bootstrap');

    expect(res.status).toBe(200);
    expect(res.body.paymentsReady).toBe(true);
  });

  it('returns paymentsReady false when paywall on and owner not connected', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    ownerFindUnique.mockResolvedValue(unreadyOwner);

    const res = await request(app()).get('/api/direct/paid-stream/bootstrap');

    expect(res.status).toBe(200);
    expect(res.body.paymentsReady).toBe(false);
  });

  it('returns paymentsReady true when paywall on and owner is relay-ready', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    ownerFindUnique.mockResolvedValue(storeReadyOwner);

    const res = await request(app()).get('/api/direct/paid-stream/bootstrap');

    expect(res.status).toBe(200);
    expect(res.body.paymentsReady).toBe(true);
  });
});

describe('GET /api/direct/:slug/verify-access — gated URL delivery', () => {
  it('grants access AND returns the streamUrl for a valid access token', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    entFindUnique.mockResolvedValue(validEntitlement());

    const res = await request(app())
      .get('/api/direct/paid-stream/verify-access')
      .set('x-fieldview-access', 'tok-1');

    expect(res.status).toBe(200);
    expect(res.body.hasAccess).toBe(true);
    expect(res.body.streamUrl).toBe(MUX_URL);
    expect(res.body.muxPlaybackId).toBe('abc123playbackid');
  });

  it('denies an email lookup and never returns an entitlement token', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindUnique.mockResolvedValue({ id: 'viewer-1', email: 'v@example.com' });
    entFindFirst.mockResolvedValue({ id: 'ent-1', tokenId: 'tok-secret', validFrom: new Date(), validTo: new Date('2999-01-01') });

    const res = await request(app()).get('/api/direct/paid-stream/verify-access?email=v@example.com');

    expect(res.status).toBe(200);
    expect(res.body.hasAccess).toBe(false);
    expect(res.body.streamUrl).toBeUndefined();
    expect(res.body.muxPlaybackId).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('tok-secret');
  });

  it('resolves an event slug to its parent and returns the event stream URL', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue({ id: 'ev-1', streamUrl: EVENT_URL });
    entFindUnique.mockResolvedValue(validEntitlement());

    const res = await request(app())
      .get('/api/direct/paid-stream/game-1/verify-access')
      .set('x-fieldview-access', 'tok-1');

    expect(res.status).toBe(200);
    expect(dsFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { slug: 'paid-stream' } }));
    expect(res.body.hasAccess).toBe(true);
    expect(res.body.streamUrl).toBe(EVENT_URL);
  });
});

describe('GET /api/direct/:slug (legacy) — no paywall bypass', () => {
  it('refuses a paywalled stream without proof of payment', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());

    const res = await request(app()).get('/api/direct/paid-stream');

    expect(res.status).toBe(403);
    expect(res.body.streamUrl).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(MUX_URL);
  });

  it('returns the URL of a paywalled stream for a valid access token', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    entFindUnique.mockResolvedValue(validEntitlement());

    const res = await request(app()).get('/api/direct/paid-stream').set('x-fieldview-access', 'tok-1');

    expect(res.status).toBe(200);
    expect(res.body.streamUrl).toBe(MUX_URL);
  });

  it('still returns the URL of a free stream', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream({ paywallEnabled: false }));

    const res = await request(app()).get('/api/direct/paid-stream');

    expect(res.status).toBe(200);
    expect(res.body.streamUrl).toBe(MUX_URL);
  });
});

describe('POST /api/direct/:slug/access-link — email a buyer their watch link', () => {
  it('emails the watch link with the access token to a buyer', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue({ tokenId: 'tok-1' });

    const res = await request(app())
      .post('/api/direct/paid-stream/access-link')
      .send({ email: 'Buyer@Example.com' });

    expect(res.status).toBe(202);
    // Checkout stores the email as typed ("Jane@…" from a phone keyboard), so the
    // lookup must ignore case or a paying parent never gets their link.
    expect(viewerFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: { equals: 'buyer@example.com', mode: 'insensitive' } } }),
    );
    expect(entFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ purchase: { viewerId: { in: ['viewer-1'] }, directStreamId: 'ds-paid', directStreamEventId: null } }),
      }),
    );
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [mail] = sendEmail.mock.calls[0] as [{ to: string; text: string }];
    expect(mail.to).toBe('buyer@example.com');
    expect(mail.text).toContain('/direct/paid-stream?access=tok-1');
    expect(JSON.stringify(res.body)).not.toContain('tok-1');
  });

  it('answers the same way and sends nothing when the email has not paid', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindMany.mockResolvedValue([]);

    const res = await request(app())
      .post('/api/direct/paid-stream/access-link')
      .send({ email: 'stranger@example.com' });

    expect(res.status).toBe(202);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('rejects an invalid email', async () => {
    const res = await request(app()).post('/api/direct/paid-stream/access-link').send({ email: 'nope' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/direct/:slug/checkout — never charge a parent who already paid', () => {
  const buyer = { email: 'Buyer@Example.com', firstName: 'Pat', lastName: 'Parent' };

  // Paid on a laptop, now on a phone: no token on this device. A second
  // purchase here would be a second charge for the same game.
  it('emails the watch link instead of starting a second checkout', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue({ tokenId: 'tok-1' });

    const res = await request(app()).post('/api/direct/paid-stream/checkout').send(buyer);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ alreadyPaid: true });
    expect(createDirectStreamCheckout).not.toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [mail] = sendEmail.mock.calls[0] as [{ to: string; text: string }];
    expect(mail.to).toBe('Buyer@Example.com');
    expect(mail.text).toContain('/direct/paid-stream?access=tok-1');
    // The link goes only to the inbox; the response must not carry it.
    expect(JSON.stringify(res.body)).not.toContain('tok-1');
  });

  it('starts checkout when the email has no current access', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue(null);
    createDirectStreamCheckout.mockResolvedValue({ purchaseId: 'purchase-1', checkoutUrl: 'https://x/checkout' });

    const res = await request(app()).post('/api/direct/paid-stream/checkout').send(buyer);

    expect(res.status).toBe(200);
    expect((res.body as { purchaseId?: string }).purchaseId).toBe('purchase-1');
    expect(createDirectStreamCheckout).toHaveBeenCalledTimes(1);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('looks only for access that is active and not expired', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue(null);
    createDirectStreamCheckout.mockResolvedValue({ purchaseId: 'purchase-2', checkoutUrl: 'https://x/checkout' });

    await request(app()).post('/api/direct/paid-stream/checkout').send(buyer);

    expect(entFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'active',
          validTo: { gte: expect.any(Date) },
          purchase: { viewerId: { in: ['viewer-1'] }, directStreamId: 'ds-paid', directStreamEventId: null },
        }),
      }),
    );
  });
});

describe('GET /api/direct/:slug/bootstrap — the season pass offer', () => {
  const seasonEnd = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
  const withPass = (over: Record<string, unknown> = {}) =>
    paywalledStream({
      paywallEnabled: false,
      priceInCents: 0,
      seasonPassEnabled: true,
      seasonPassPriceInCents: 5000,
      seasonStartsAt: null,
      seasonEndsAt: seasonEnd,
      seasonLabel: '2026–27 Soccer',
      ...over,
    });

  it('offers the pass on the team page and its game pages when the coach can take payments', async () => {
    ownerFindUnique.mockResolvedValue(storeReadyOwner);
    dsFindUnique.mockResolvedValue(withPass());
    eventFindUnique.mockResolvedValue({ id: 'ev-1', eventSlug: 'game-1', status: 'active', title: 'G', paywallEnabled: true, priceInCents: 700 });

    for (const path of ['/api/direct/paid-stream/bootstrap', '/api/direct/paid-stream/game-1/bootstrap']) {
      const res = await request(app()).get(path);
      expect(res.body.seasonPass).toEqual({
        priceInCents: 5000,
        startsAt: null,
        endsAt: seasonEnd.toISOString(),
        label: '2026–27 Soccer',
      });
    }
  });

  it('offers nothing when the coach cannot take payments, or there is no pass', async () => {
    ownerFindUnique.mockResolvedValue(unreadyOwner);
    dsFindUnique.mockResolvedValue(withPass());
    expect((await request(app()).get('/api/direct/paid-stream/bootstrap')).body.seasonPass).toBeNull();

    ownerFindUnique.mockResolvedValue(storeReadyOwner);
    dsFindUnique.mockResolvedValue(withPass({ seasonPassEnabled: false }));
    expect((await request(app()).get('/api/direct/paid-stream/bootstrap')).body.seasonPass).toBeNull();
  });
});

describe('POST /api/direct/:slug/checkout — the season pass', () => {
  // Its own address: the watch-link email goes out at most once per 5 minutes per address.
  const buyer = { email: 'Season@Example.com', firstName: 'Pat', lastName: 'Parent', seasonPass: true };

  it('emails the watch link, to the team page, to a parent who already has the pass', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue({ id: 'ev-1', title: 'TCHS vs Rovers' });
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue({ tokenId: 'tok-pass' });

    const res = await request(app()).post('/api/direct/paid-stream/game-1/checkout').send(buyer);

    expect(res.body).toEqual({ alreadyPaid: true });
    expect(createDirectStreamCheckout).not.toHaveBeenCalled();
    expect(entFindFirst.mock.calls[0][0].where.purchase).toEqual({
      viewerId: { in: ['viewer-1'] },
      directStreamId: 'ds-paid',
      seasonPass: true,
    });
    const text = sendEmail.mock.calls[0][0].text as string;
    expect(text).toContain('/direct/paid-stream?access=tok-pass');
    expect(text).toContain('season pass');
  });

  it("a game ticket doesn't stop a parent buying the pass", async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue(null);
    createDirectStreamCheckout.mockResolvedValue({ purchaseId: 'purchase-pass', checkoutUrl: 'https://x/checkout' });

    const res = await request(app()).post('/api/direct/paid-stream/checkout').send(buyer);

    expect(res.body.purchaseId).toBe('purchase-pass');
    expect(createDirectStreamCheckout).toHaveBeenCalledWith(
      'paid-stream',
      'Season@Example.com',
      'Pat',
      'Parent',
      undefined,
      undefined,
      { seasonPass: true },
    );
  });
});

describe('one game at a time', () => {
  const game = (over: Record<string, unknown> = {}) => ({
    id: 'ev-1',
    eventSlug: 'game-1',
    status: 'active',
    title: 'TCHS vs Rovers',
    streamUrl: EVENT_URL,
    paywallEnabled: null,
    priceInCents: null,
    paywallMessage: null,
    ...over,
  });
  const ticket = (directStreamEventId: string | null) =>
    validEntitlement({ purchase: { directStreamId: 'ds-paid', directStreamEventId } });
  const bootstrap = (token?: string) => {
    const r = request(app()).get('/api/direct/paid-stream/game-1/bootstrap');
    return token ? r.set('x-fieldview-access', token) : r;
  };

  it('plays a free game on a paid team page with no ticket', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game({ paywallEnabled: false }));

    const res = await bootstrap();

    expect(res.body).toMatchObject({ paywallEnabled: false, streamLocked: false, streamUrl: EVENT_URL });
  });

  it("locks a paid game on a free team page and shows the game's price and scope", async () => {
    dsFindUnique.mockResolvedValue(paywalledStream({ paywallEnabled: false, priceInCents: 0 }));
    eventFindUnique.mockResolvedValue(game({ paywallEnabled: true, priceInCents: 500, paywallMessage: 'Senior night' }));

    const res = await bootstrap();

    expect(res.body).toMatchObject({
      paywallEnabled: true,
      priceInCents: 500,
      paywallMessage: 'Senior night',
      paywallScope: 'game',
      streamLocked: true,
      streamUrl: null,
    });
    expect(res.body.muxPlaybackId).toBeNull();
  });

  it('follows the team page when the game says nothing', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game());

    const res = await bootstrap();

    expect(res.body).toMatchObject({ paywallEnabled: true, priceInCents: 4999, streamLocked: true });
  });

  it('opens a game for the ticket bought for it', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game());
    entFindUnique.mockResolvedValue(ticket('ev-1'));

    expect((await bootstrap('tok')).body).toMatchObject({ streamLocked: false, streamUrl: EVENT_URL });
  });

  it('keeps a game locked for a ticket bought for another game', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game());
    entFindUnique.mockResolvedValue(ticket('ev-2'));

    expect((await bootstrap('tok')).body).toMatchObject({ streamLocked: true, streamUrl: null });
  });

  it('still opens a game for an older team-wide ticket', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game());
    entFindUnique.mockResolvedValue(ticket(null));

    expect((await bootstrap('tok')).body).toMatchObject({ streamLocked: false });
  });

  it('does not let a ticket for a game open the team page', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    entFindUnique.mockResolvedValue(ticket('ev-1'));

    const res = await request(app()).get('/api/direct/paid-stream/bootstrap').set('x-fieldview-access', 'tok');

    expect(res.body).toMatchObject({ streamLocked: true, streamUrl: null });
  });

  it('verify-access: a free game needs no ticket, a paid one needs its own', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game({ paywallEnabled: false }));
    const free = await request(app()).get('/api/direct/paid-stream/game-1/verify-access');
    expect(free.body).toMatchObject({ hasAccess: true, reason: 'no_paywall' });

    eventFindUnique.mockResolvedValue(game());
    entFindUnique.mockResolvedValue(ticket('ev-2'));
    const wrong = await request(app()).get('/api/direct/paid-stream/game-1/verify-access').set('x-fieldview-access', 'tok');
    expect(wrong.body).toMatchObject({ hasAccess: false });
    expect(wrong.body.streamUrl).toBeUndefined();

    entFindUnique.mockResolvedValue(ticket('ev-1'));
    const right = await request(app()).get('/api/direct/paid-stream/game-1/verify-access').set('x-fieldview-access', 'tok');
    expect(right.body).toMatchObject({ hasAccess: true, streamUrl: EVENT_URL });
  });

  it('checkout from a game page looks for a ticket for that game, and emails its link', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game());
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue({ tokenId: 'tok-1' });

    const res = await request(app())
      .post('/api/direct/paid-stream/game-1/checkout')
      .send({ email: 'b@example.com', firstName: 'B', lastName: 'C' });

    expect(res.body).toEqual({ alreadyPaid: true });
    expect(entFindFirst.mock.calls[0][0].where.purchase).toMatchObject({
      directStreamId: 'ds-paid',
      OR: [{ directStreamEventId: 'ev-1' }, { directStreamEventId: null }],
    });
    expect(sendEmail.mock.calls[0][0].text).toContain('/direct/paid-stream/game-1?access=tok-1');
    expect(sendEmail.mock.calls[0][0].text).toContain('Here is your link to watch TCHS vs Rovers:');
  });

  it("'Email me my watch link' on a game page names the game and links to it", async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(game());
    viewerFindMany.mockResolvedValue([{ id: 'viewer-1' }]);
    entFindFirst.mockResolvedValue({ tokenId: 'tok-1' });

    const res = await request(app()).post('/api/direct/paid-stream/game-1/access-link').send({ email: 'b@example.com' });

    expect(res.status).toBe(202);
    const text = sendEmail.mock.calls[0][0].text as string;
    expect(text).toContain('Here is your link to watch TCHS vs Rovers:');
    expect(text).toContain('/direct/paid-stream/game-1?access=tok-1');
  });

  it('checkout for a game that does not exist is a 404, not a charge', async () => {
    dsFindUnique.mockResolvedValue(paywalledStream());
    eventFindUnique.mockResolvedValue(null);

    const res = await request(app())
      .post('/api/direct/paid-stream/nope/checkout')
      .send({ email: 'b@example.com', firstName: 'B', lastName: 'C' });

    expect(res.status).toBe(404);
    expect(createDirectStreamCheckout).not.toHaveBeenCalled();
  });
});


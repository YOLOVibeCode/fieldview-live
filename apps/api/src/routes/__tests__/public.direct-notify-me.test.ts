/**
 * Reminder sign-up ("notify me"): a page or viewer that is not there gets a 404 answer.
 *
 * The handlers run detached (`void (async () => …)()`), so a 404 has to be handed to `next`.
 * Thrown from the handler's own catch it reaches nobody: the request is never answered and
 * the rejection is left unhandled. A game page key (`team/game`) is the everyday case: the
 * stream page asks for reminders with its own key after a sign-up, and reminders are kept
 * per team page.
 */

import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { rewriteHierarchicalPublicDirectPath } from '../../lib/direct-slug';
import { errorHandler } from '../../middleware/errorHandler';
import { createPublicDirectNotifyMeRouter } from '../public.direct-notify-me';

const service = vi.hoisted(() => ({
  subscribe: vi.fn(),
  subscribeById: vi.fn(),
  checkSubscription: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock('../../lib/prisma', () => ({ prisma: {} }));

vi.mock('../../services/notify-me.implementations', () => ({
  createNotifyMeService: () => service,
}));

const VIEWER = '6f1c2d3e-0000-4000-8000-000000000001';

interface Answer {
  error?: { code: string; message: string };
  status?: string;
  viewerId?: string;
}

/** The router as server.ts mounts it: after the sign-in router, which folds `team/game` into one key. */
function app(): Express {
  const a = express();
  a.use(express.json());
  const signIn = express.Router();
  signIn.use(rewriteHierarchicalPublicDirectPath);
  a.use('/api/public', signIn);
  a.use('/api/public/direct', createPublicDirectNotifyMeRouter());
  a.use(errorHandler);
  return a;
}

const notFound = (slug: string) => new Error(`Stream not found: ${slug}`);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /direct/:slug/notify-me', () => {
  it('signs a viewer up on a team page', async () => {
    service.subscribeById.mockResolvedValue({ status: 'subscribed', viewerId: VIEWER });

    const res = await request(app())
      .post('/api/public/direct/tchs/notify-me')
      .send({ viewerIdentityId: VIEWER });

    expect(res.status).toBe(200);
    expect(res.body as Answer).toEqual({ status: 'subscribed', viewerId: VIEWER });
    expect(service.subscribeById).toHaveBeenCalledWith({ slug: 'tchs', viewerIdentityId: VIEWER });
  });

  it('answers 404 for a page that is not there', async () => {
    service.subscribeById.mockRejectedValue(notFound('nope'));

    const res = await request(app())
      .post('/api/public/direct/nope/notify-me')
      .send({ viewerIdentityId: VIEWER });

    expect(res.status).toBe(404);
    expect((res.body as Answer).error).toMatchObject({ code: 'NOT_FOUND', message: 'Stream not found: nope' });
  });

  it('answers 404 for a game page key, which is what the stream page sends after a sign-up', async () => {
    service.subscribeById.mockRejectedValue(notFound('tchs/soccer-varsity'));

    const res = await request(app())
      .post('/api/public/direct/tchs/soccer-varsity/notify-me')
      .send({ viewerIdentityId: VIEWER });

    expect(service.subscribeById).toHaveBeenCalledWith({
      slug: 'tchs/soccer-varsity',
      viewerIdentityId: VIEWER,
    });
    expect(res.status).toBe(404);
    expect((res.body as Answer).error).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('answers 404 for a viewer that is not there', async () => {
    service.subscribeById.mockRejectedValue(new Error('Viewer not found'));

    const res = await request(app())
      .post('/api/public/direct/tchs/notify-me')
      .send({ viewerIdentityId: VIEWER });

    expect(res.status).toBe(404);
    expect((res.body as Answer).error).toMatchObject({ code: 'NOT_FOUND', message: 'Viewer not found' });
  });

  it('answers 404 by email as well', async () => {
    service.subscribe.mockRejectedValue(notFound('nope'));

    const res = await request(app())
      .post('/api/public/direct/nope/notify-me')
      .send({ email: 'pat@example.com' });

    expect(res.status).toBe(404);
  });

  it('still answers 500 for a fault of its own', async () => {
    service.subscribeById.mockRejectedValue(new Error('database is away'));

    const res = await request(app())
      .post('/api/public/direct/tchs/notify-me')
      .send({ viewerIdentityId: VIEWER });

    expect(res.status).toBe(500);
  });
});

describe('GET /direct/:slug/notify-me/status', () => {
  /** On its own: the sign-in router's rewrite does not know this three-part path. */
  function statusApp(): Express {
    const a = express();
    a.use('/api/public/direct', createPublicDirectNotifyMeRouter());
    a.use(errorHandler);
    return a;
  }

  it('answers 404 for a page that is not there', async () => {
    service.checkSubscription.mockRejectedValue(notFound('nope'));

    const res = await request(statusApp())
      .get('/api/public/direct/nope/notify-me/status')
      .query({ viewerIdentityId: VIEWER });

    expect(res.status).toBe(404);
    expect((res.body as Answer).error).toMatchObject({ code: 'NOT_FOUND', message: 'Stream not found: nope' });
  });
});

describe('DELETE /direct/:slug/notify-me', () => {
  it('answers 404 for a page that is not there', async () => {
    service.unsubscribe.mockRejectedValue(notFound('nope'));

    const res = await request(app())
      .delete('/api/public/direct/nope/notify-me')
      .send({ viewerIdentityId: VIEWER });

    expect(res.status).toBe(404);
    expect((res.body as Answer).error).toMatchObject({ code: 'NOT_FOUND', message: 'Stream not found: nope' });
  });

  it('answers 404 when the viewer was not signed up for reminders', async () => {
    service.unsubscribe.mockResolvedValue({ status: 'not_found' });

    const res = await request(app())
      .delete('/api/public/direct/tchs/notify-me')
      .send({ viewerIdentityId: VIEWER });

    expect(res.status).toBe(404);
    expect((res.body as Answer).error).toMatchObject({ message: 'Subscription not found' });
  });
});

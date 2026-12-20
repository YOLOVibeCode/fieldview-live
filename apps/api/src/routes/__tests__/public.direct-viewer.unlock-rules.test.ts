/**
 * Email sign-up: who may not sign up as what.
 *
 * - A name that would read as the coach is refused, the same as when joining with just a name.
 * - An address FieldView makes up for itself (a name-only guest, the coach's own viewer row)
 *   is not a sign-up address: a guest stays a guest on pages that ask for an email.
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
    viewerIdentity: { upsert: vi.fn() },
    directStreamRegistration: { findUnique: vi.fn(), create: vi.fn() },
  },
}));

vi.mock('../../lib/ensure-game', () => ({
  ensureGameForDirectStream: vi.fn().mockResolvedValue('game-1'),
}));

vi.mock('../../lib/email', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/email')>()),
  sendEmail: vi.fn().mockResolvedValue(undefined),
}));

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as {
  directStream: { findUnique: Mock };
  viewerIdentity: { upsert: Mock };
  directStreamRegistration: { findUnique: Mock; create: Mock };
};

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/public', createDirectViewerRouter());
  a.use(errorHandler);
  return a;
}

interface Answer {
  error: { message: string; details: unknown };
  viewer: { displayName: string };
  viewerToken: string;
}

async function signUp(body: Record<string, unknown>): Promise<{ status: number; body: Answer }> {
  const res = await request(app()).post('/api/public/direct/tchs/viewer/unlock').send(body);
  return { status: res.status, body: res.body as Answer };
}

beforeEach(() => {
  vi.clearAllMocks();
  db.directStream.findUnique.mockResolvedValue({
    id: 'ds-1',
    slug: 'tchs',
    title: 'TCHS Soccer',
    ownerAccountId: 'owner-1',
    scheduledStartAt: null,
    priceInCents: 0,
  });
  db.viewerIdentity.upsert.mockImplementation(({ create }: { create: Record<string, unknown> }) =>
    Promise.resolve({ id: 'viewer-1', wantsReminders: false, ...create }),
  );
  // Already registered on the page: no welcome email in these tests.
  db.directStreamRegistration.findUnique.mockResolvedValue({ id: 'reg-1' });
});

describe('POST /direct/:slug/viewer/unlock: names kept for the coach', () => {
  it.each([
    ['Coach', undefined],
    ['coach', ''],
    ['Admin', undefined],
    ['Tigers Admin', undefined],
    ['TCHS Soccer Admin', ''],
    ['FieldView', 'Support'],
  ])('refuses %j (last name %j) and saves nothing', async (firstName, lastName) => {
    const res = await signUp({ email: 'fan@example.com', firstName, lastName });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('That name is kept for the coach. Pick another one.');
    expect(res.body.error.details).toEqual({ reason: 'name_reserved' });
    expect(db.viewerIdentity.upsert).not.toHaveBeenCalled();
    expect(db.directStreamRegistration.create).not.toHaveBeenCalled();
  });

  it.each([
    ['Coach', 'Mike', 'Coach M.'],
    // The form splits "Tigers Admin" into two names; it is shown as "Tigers A.", which is nobody's title.
    ['Tigers', 'Admin', 'Tigers A.'],
    ['Pat', undefined, 'Pat'],
  ])('signs %j %j in as %j', async (firstName, lastName, shownAs) => {
    const res = await signUp({ email: 'fan@example.com', firstName, lastName });

    expect(res.status).toBe(200);
    expect(res.body.viewer.displayName).toBe(shownAs);
    expect(verifyViewerToken(res.body.viewerToken).displayName).toBe(shownAs);
  });
});

describe('POST /direct/:slug/viewer/unlock: addresses FieldView makes up', () => {
  it.each([
    'anon-6f1c2d3e@guest.fieldview.live',
    'ANON-6F1C2D3E@Guest.FieldView.Live',
    'admin@tchs.fieldview.live',
  ])('refuses %s and saves nothing', async (email) => {
    const res = await signUp({ email, firstName: 'Pat', lastName: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Use your own email address to sign up.');
    expect(res.body.error.details).toEqual({ reason: 'email_placeholder' });
    expect(db.viewerIdentity.upsert).not.toHaveBeenCalled();
    expect(db.directStreamRegistration.create).not.toHaveBeenCalled();
  });

  it('still takes an ordinary address', async () => {
    const res = await signUp({ email: 'admin@example.com', firstName: 'Pat', lastName: 'Lee' });

    expect(res.status).toBe(200);
    expect(db.viewerIdentity.upsert).toHaveBeenCalledTimes(1);
  });
});

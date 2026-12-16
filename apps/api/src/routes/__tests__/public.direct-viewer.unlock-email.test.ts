/**
 * Unlock registration email: APP_URL links, once per viewer per team page.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';

import { prisma } from '../../lib/prisma';
import { sendEmail } from '../../lib/email';
import { logger } from '../../lib/logger';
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

vi.mock('../../lib/email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/email')>();
  return {
    ...actual,
    sendEmail: vi.fn(),
  };
});

const dsFindUnique = prisma.directStream.findUnique as unknown as ReturnType<typeof vi.fn>;
const viewerUpsert = prisma.viewerIdentity.upsert as unknown as ReturnType<typeof vi.fn>;
const regFindUnique = prisma.directStreamRegistration.findUnique as unknown as ReturnType<
  typeof vi.fn
>;
const regCreate = prisma.directStreamRegistration.create as unknown as ReturnType<typeof vi.fn>;
const sendEmailMock = vi.mocked(sendEmail);

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/public', createDirectViewerRouter());
  a.use(errorHandler);
  return a;
}

const STREAM = {
  id: 'ds-1',
  slug: 'stingquinn',
  title: 'Sting vs Storm',
  ownerAccountId: 'owner-1',
  scheduledStartAt: new Date('2026-11-22T16:00:00.000Z'),
  priceInCents: 0,
};

const VIEWER = {
  id: 'viewer-1',
  email: 'parent@example.com',
  firstName: 'Pat',
  lastName: 'Parent',
  createdAt: new Date('2026-01-01'),
  phoneE164: null,
  smsOptOut: false,
  optOutAt: null,
  lastSeenAt: new Date(),
  wantsReminders: true,
  emailVerifiedAt: null,
};

const UNLOCK_BODY = {
  email: 'parent@example.com',
  firstName: 'Pat',
  lastName: 'Parent',
  wantsReminders: true,
};

function mockStreamAndViewer(): void {
  dsFindUnique.mockResolvedValue(STREAM);
  viewerUpsert.mockResolvedValue(VIEWER);
}

async function unlock(): Promise<request.Response> {
  return request(app()).post('/api/public/direct/stingquinn/viewer/unlock').send(UNLOCK_BODY);
}

describe('POST /api/public/direct/:slug/viewer/unlock registration email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendEmailMock.mockResolvedValue(undefined);
    mockStreamAndViewer();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends one registration email whose watch link uses APP_URL', async () => {
    vi.stubEnv('APP_URL', 'https://dev.fieldview.live/');
    regFindUnique.mockResolvedValue(null);
    regCreate.mockResolvedValue({ id: 'reg-1' });

    const res = await unlock();

    expect(res.status).toBe(200);
    expect(regCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        directStreamId: 'ds-1',
        viewerIdentityId: 'viewer-1',
      }),
    });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    expect(sendEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'parent@example.com',
        subject: "You're registered for Sting vs Storm",
        html: expect.stringContaining('https://dev.fieldview.live/direct/stingquinn'),
      })
    );
    expect(sendEmailMock.mock.calls[0]?.[0].html).not.toContain('localhost');
  });

  it('falls back to https://fieldview.live when APP_URL is unset', async () => {
    vi.stubEnv('APP_URL', '');
    vi.stubEnv('WEB_URL', 'http://localhost:4300');
    regFindUnique.mockResolvedValue(null);
    regCreate.mockResolvedValue({ id: 'reg-1' });

    const res = await unlock();

    expect(res.status).toBe(200);
    expect(sendEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('https://fieldview.live/direct/stingquinn'),
      })
    );
  });

  it('does not send again when the viewer is already registered on the team page', async () => {
    vi.stubEnv('APP_URL', 'https://dev.fieldview.live');
    regFindUnique.mockResolvedValue({ id: 'reg-1', directStreamId: 'ds-1', viewerIdentityId: 'viewer-1' });

    const res = await unlock();

    expect(res.status).toBe(200);
    expect(regCreate).not.toHaveBeenCalled();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('logs a rejected send and still returns 200', async () => {
    vi.stubEnv('APP_URL', 'https://dev.fieldview.live');
    regFindUnique.mockResolvedValue(null);
    regCreate.mockResolvedValue({ id: 'reg-1' });
    sendEmailMock.mockRejectedValue(new Error('relay down'));
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => logger);

    const res = await unlock();

    expect(res.status).toBe(200);
    expect(res.body.viewerToken).toBeTruthy();
    await vi.waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ viewerId: 'viewer-1' }),
        'Failed to send registration email'
      );
    });
  });
});

describe('POST /api/public/direct/:slug/viewer/unlock with a one-word name', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendEmailMock.mockResolvedValue(undefined);
    mockStreamAndViewer();
    regFindUnique.mockResolvedValue({ id: 'reg-1' });
  });

  it('signs the viewer in under the one name the form asks for', async () => {
    // The page's form has a single name field and sends what is left after the first word as lastName.
    const res = await request(app())
      .post('/api/public/direct/stingquinn/viewer/unlock')
      .send({ email: 'parent@example.com', firstName: 'Pat', lastName: '' });

    expect(res.status).toBe(200);
    expect(res.body.viewer.displayName).toBe('Pat');
    expect(viewerUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ firstName: 'Pat', lastName: '' }) }),
    );
  });

  it('still refuses a missing name', async () => {
    const res = await request(app())
      .post('/api/public/direct/stingquinn/viewer/unlock')
      .send({ email: 'parent@example.com', firstName: '  ', lastName: '' });
    expect(res.status).toBe(400);
  });
});

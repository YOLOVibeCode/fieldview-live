/**
 * Resending the verification email: an address that never registered gets a 404 answer.
 *
 * The handler runs detached, so the 404 has to be handed to `next`; thrown from its own
 * catch the request is never answered.
 */

import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '../../lib/prisma';
import { errorHandler } from '../../middleware/errorHandler';
import { createPublicDirectRegistrationRouter } from '../public.direct-registration';

const resendVerification = vi.hoisted(() => vi.fn());

vi.mock('../../lib/prisma', () => ({
  prisma: { directStream: { findUnique: vi.fn() } },
}));

vi.mock('../../services/RegistrationService', () => ({
  RegistrationService: vi.fn().mockImplementation(() => ({ resendVerification })),
}));

const findStream = (prisma as unknown as { directStream: { findUnique: ReturnType<typeof vi.fn> } })
  .directStream.findUnique;

interface Answer {
  error?: { code: string; message: string };
  message?: string;
}

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/public/direct', createPublicDirectRegistrationRouter());
  a.use(errorHandler);
  return a;
}

const resend = (slug: string) =>
  request(app()).post(`/api/public/direct/${slug}/resend-verification`).send({ email: 'pat@example.com' });

beforeEach(() => {
  vi.clearAllMocks();
  findStream.mockResolvedValue({ id: 'ds-1', slug: 'tchs' });
});

describe('POST /direct/:slug/resend-verification', () => {
  it('sends the email again for a registered address', async () => {
    resendVerification.mockResolvedValue(undefined);

    const res = await resend('tchs');

    expect(res.status).toBe(200);
    expect(resendVerification).toHaveBeenCalledWith('ds-1', 'pat@example.com');
  });

  it('answers 404 for an address that never registered', async () => {
    resendVerification.mockRejectedValue(new Error('Viewer with email pat@example.com not found'));

    const res = await resend('tchs');

    expect(res.status).toBe(404);
    expect((res.body as Answer).error).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Viewer not found. Please register first.',
    });
  });

  it('answers 404 for a page that is not there', async () => {
    findStream.mockResolvedValue(null);

    const res = await resend('nope');

    expect(res.status).toBe(404);
    expect(resendVerification).not.toHaveBeenCalled();
  });

  it('still answers 500 for a fault of its own', async () => {
    resendVerification.mockRejectedValue(new Error('mail relay is away'));

    const res = await resend('tchs');

    expect(res.status).toBe(500);
  });
});

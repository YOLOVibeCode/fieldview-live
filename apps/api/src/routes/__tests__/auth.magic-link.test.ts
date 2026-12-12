/**
 * Owner magic-link routes.
 *
 * - Anyone may ask for a sign-in link; the answer never says whether the email has an account.
 * - The token travels in the request body on consume, never in the API URL.
 */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { MAGIC_LINK_GENERIC_MESSAGE } from '@fieldview/data-model';

import { AppError, formatErrorResponse, UnauthorizedError } from '../../lib/errors';
import type { IMagicLinkConsumer, IMagicLinkRequester } from '../../services/IOwnerMagicLinkService';
import { createMagicLinkRouter } from '../auth.magic-link';

vi.mock('../../middleware/rateLimit', () => {
  const pass = (_req: Request, _res: Response, next: NextFunction): void => next();
  return { magicLinkRequestRateLimit: pass, magicLinkConsumeRateLimit: pass };
});

type ServiceMock = IMagicLinkRequester & IMagicLinkConsumer & { request: Mock; consume: Mock };

let service: ServiceMock;

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/auth/magic-link', createMagicLinkRouter(service));
  a.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json(formatErrorResponse(err));
    }
    return res.status(500).json({ error: { code: 'UNEXPECTED', message: String(err) } });
  });
  return a;
}

beforeEach(() => {
  service = {
    request: vi.fn().mockResolvedValue({ success: true, message: MAGIC_LINK_GENERIC_MESSAGE }),
    consume: vi.fn(),
  };
});

describe('POST /api/auth/magic-link/request', () => {
  it('asks the service and answers with the same message for everyone', async () => {
    const res = await request(app())
      .post('/api/auth/magic-link/request')
      .send({ email: 'Coach@Example.com' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, message: MAGIC_LINK_GENERIC_MESSAGE });
    expect(service.request).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'coach@example.com' })
    );
  });
});

describe('POST /api/auth/magic-link/consume', () => {
  it('returns the same shape as password login', async () => {
    const expiresAt = new Date('2026-12-18T00:00:00.000Z');
    service.consume.mockResolvedValue({
      account: { id: 'acct-1', name: 'TCHS', status: 'active' },
      token: { token: 'jwt-owner', expiresAt },
    });

    const res = await request(app()).post('/api/auth/magic-link/consume').send({ token: 'raw-token' });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual({ token: 'jwt-owner', expiresAt: expiresAt.toISOString() });
    expect(res.body.account.id).toBe('acct-1');
    expect(service.consume).toHaveBeenCalledWith('raw-token');
  });

  it('returns 401 for an invalid or expired link', async () => {
    service.consume.mockRejectedValue(new UnauthorizedError('This sign-in link is invalid or has expired.'));

    const res = await request(app()).post('/api/auth/magic-link/consume').send({ token: 'spent' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

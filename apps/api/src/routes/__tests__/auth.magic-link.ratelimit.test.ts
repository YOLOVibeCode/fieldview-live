/**
 * Magic-link request limiter: 5 per IP per 15 minutes (in-memory in tests).
 */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { MAGIC_LINK_GENERIC_MESSAGE } from '@fieldview/data-model';

import { AppError, formatErrorResponse } from '../../lib/errors';
import type { IOwnerMagicLinkService } from '../../services/IOwnerMagicLinkService';
import { createMagicLinkRouter } from '../auth.magic-link';

function app(): Express {
  const service: IOwnerMagicLinkService = {
    request: vi.fn().mockResolvedValue({ success: true, message: MAGIC_LINK_GENERIC_MESSAGE }),
    consume: vi.fn(),
  };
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

describe('POST /api/auth/magic-link/request rate limit', () => {
  it('refuses the sixth request from the same IP', async () => {
    const a = app();
    for (let i = 0; i < 5; i += 1) {
      const res = await request(a).post('/api/auth/magic-link/request').send({ email: 'coach@example.com' });
      expect(res.status).toBe(200);
    }
    const blocked = await request(a).post('/api/auth/magic-link/request').send({ email: 'coach@example.com' });
    expect(blocked.status).toBe(429);
  });
});

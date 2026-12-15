/**
 * Owner magic-link sign-in.
 *
 * POST /api/auth/magic-link/request  { email }  → 200, the same answer for every email
 * POST /api/auth/magic-link/consume  { token }  → 200 { account, token } like /api/owners/login
 *
 * The token travels in the request body, never in the API URL.
 */
import { Router, type NextFunction, type Request, type Response } from 'express';

import {
  MagicLinkConsumeSchema,
  MagicLinkRequestSchema,
} from '@fieldview/data-model';

import { prisma } from '../lib/prisma';
import { magicLinkConsumeRateLimit, magicLinkRequestRateLimit } from '../middleware/rateLimit';
import { validateRequest } from '../middleware/validation';
import { OwnerLoginTokenRepository } from '../repositories/implementations/OwnerLoginTokenRepository';
import type { IOwnerMagicLinkService } from '../services/IOwnerMagicLinkService';
import { OwnerMagicLinkService } from '../services/OwnerMagicLinkService';

function defaultService(): IOwnerMagicLinkService {
  return new OwnerMagicLinkService(new OwnerLoginTokenRepository(prisma), prisma);
}

export function createMagicLinkRouter(service: IOwnerMagicLinkService = defaultService()): Router {
  const router = Router();

  router.post(
    '/request',
    validateRequest({ body: MagicLinkRequestSchema }),
    magicLinkRequestRateLimit,
    (req: Request, res: Response, next: NextFunction) => {
      void (async () => {
        try {
          const { email } = req.body as { email: string };
          const result = await service.request({
            email,
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
          });
          res.status(200).json({ success: true, message: result.message });
        } catch (error) {
          next(error);
        }
      })();
    }
  );

  router.post(
    '/consume',
    validateRequest({ body: MagicLinkConsumeSchema }),
    magicLinkConsumeRateLimit,
    (req: Request, res: Response, next: NextFunction) => {
      void (async () => {
        try {
          const { token } = req.body as { token: string };
          const result = await service.consume(token);
          res.status(200).json(result);
        } catch (error) {
          next(error);
        }
      })();
    }
  );

  return router;
}

/**
 * Co-owners of an account.
 *
 * GET    /api/owners/me/team                 who is on the account, and who is asking (any login)
 * POST   /api/owners/me/team/invite          { email, level: 'owner' | 'manager' }   (Owners)
 * POST   /api/owners/me/team/:userId/resend  send the invitation again               (Owners)
 * PATCH  /api/owners/me/team/:userId         { level }                                (Owners)
 * DELETE /api/owners/me/team/:userId         remove a login                           (Owners)
 *
 * An account always keeps one active Owner; the service refuses (409) any change that would break that.
 */

import express, { type Router } from 'express';
import { z } from 'zod';

import { NotFoundError, UnauthorizedError } from '../lib/errors';
import { logger } from '../lib/logger';
import { levelOfRole } from '../lib/owner-roles';
import { prisma } from '../lib/prisma';
import { requireOwnerAuth, requireOwnerLevel, type AuthRequest } from '../middleware/auth';
import { ownerInviteRateLimit } from '../middleware/rateLimit';
import { validateRequest } from '../middleware/validation';
import { PasswordResetTokenRepository } from '../repositories/implementations/PasswordResetTokenRepository';
import { authEmailService } from '../lib/authEmailService';
import { OwnerTeamService } from '../services/OwnerTeamService';

const router = express.Router();

let serviceInstance: OwnerTeamService | null = null;

function getService(): OwnerTeamService {
  if (!serviceInstance) {
    serviceInstance = new OwnerTeamService(prisma, new PasswordResetTokenRepository(prisma), authEmailService);
  }
  return serviceInstance;
}

/** Lets tests inject a fake service. */
export function setOwnerTeamService(service: OwnerTeamService): void {
  serviceInstance = service;
}

const LevelSchema = z.enum(['owner', 'manager']);
const InviteSchema = z.object({ email: z.string().trim().email().max(254), level: LevelSchema });
const ChangeLevelSchema = z.object({ level: LevelSchema });
const UuidSchema = z.string().uuid();

function login(req: AuthRequest): { accountId: string; userId: string; email: string } {
  if (!req.ownerAccountId || !req.ownerUserId || !req.ownerEmail) {
    throw new UnauthorizedError('Owner account ID not found');
  }
  return { accountId: req.ownerAccountId, userId: req.ownerUserId, email: req.ownerEmail };
}

/** An id that is not an id is a login that is not there. */
function targetId(req: AuthRequest): string {
  const parsed = UuidSchema.safeParse(req.params.userId);
  if (!parsed.success) {
    throw new NotFoundError('Login not found');
  }
  return parsed.data;
}

router.get('/me/team', requireOwnerAuth, (req: AuthRequest, res, next) => {
  void (async () => {
    try {
      const me = login(req);
      const members = await getService().list(me.accountId, me.userId);
      res.json({
        you: { id: me.userId, email: me.email, role: req.ownerRole, level: levelOfRole(req.ownerRole) ?? 'manager' },
        members,
      });
    } catch (error) {
      next(error);
    }
  })();
});

router.post(
  '/me/team/invite',
  requireOwnerAuth,
  requireOwnerLevel,
  ownerInviteRateLimit,
  validateRequest({ body: InviteSchema }),
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const me = login(req);
        const body = InviteSchema.parse(req.body);
        const result = await getService().invite(me.accountId, me.email, body);
        logger.info({ accountId: me.accountId, by: me.userId, level: body.level }, 'Owner invited a co-owner');
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    })();
  },
);

router.post(
  '/me/team/:userId/resend',
  requireOwnerAuth,
  requireOwnerLevel,
  ownerInviteRateLimit,
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const me = login(req);
        res.json(await getService().resendInvite(me.accountId, targetId(req), me.email));
      } catch (error) {
        next(error);
      }
    })();
  },
);

router.patch(
  '/me/team/:userId',
  requireOwnerAuth,
  requireOwnerLevel,
  validateRequest({ body: ChangeLevelSchema }),
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const me = login(req);
        const { level } = ChangeLevelSchema.parse(req.body);
        const member = await getService().changeLevel(me.accountId, targetId(req), level, me.userId);
        res.json({ member });
      } catch (error) {
        next(error);
      }
    })();
  },
);

router.delete('/me/team/:userId', requireOwnerAuth, requireOwnerLevel, (req: AuthRequest, res, next) => {
  void (async () => {
    try {
      const me = login(req);
      await getService().remove(me.accountId, targetId(req));
      res.json({ removed: true });
    } catch (error) {
      next(error);
    }
  })();
});

export function createOwnersTeamRouter(): Router {
  return router;
}

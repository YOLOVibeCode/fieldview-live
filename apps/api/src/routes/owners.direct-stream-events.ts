/**
 * Owner games under a team page (DirectStream).
 *
 * GET    /api/owners/direct-streams/:id/games
 * POST   /api/owners/direct-streams/:id/games
 * PATCH  /api/owners/direct-streams/:id/games/:gameId
 * POST   /api/owners/direct-streams/:id/games/:gameId/archive
 */

import express, { type Router } from 'express';
import { CreateOwnerGameSchema, UpdateOwnerGameSchema } from '@fieldview/data-model';

import { NotFoundError, UnauthorizedError } from '../lib/errors';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { forbidManagerMoneyFields, requireOwnerAuth, type AuthRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { DirectStreamEventRepository } from '../repositories/DirectStreamEventRepository';
import { OwnerDirectStreamRepository } from '../repositories/OwnerDirectStreamRepository';
import { DirectStreamEventService } from '../services/DirectStreamEventService';
import { OwnerDirectStreamService } from '../services/OwnerDirectStreamService';
import { OwnerGameService } from '../services/OwnerGameService';

const router = express.Router();

let serviceInstance: OwnerGameService | null = null;

function getService(): OwnerGameService {
  if (!serviceInstance) {
    const streamRepo = new OwnerDirectStreamRepository(prisma);
    const eventRepo = new DirectStreamEventRepository(prisma);
    serviceInstance = new OwnerGameService(
      new OwnerDirectStreamService(streamRepo, streamRepo),
      new DirectStreamEventService(eventRepo, eventRepo),
      {
        paymentsOf: (ownerAccountId) =>
          prisma.ownerAccount.findUnique({
            where: { id: ownerAccountId },
            select: { marketplaceSellerKey: true, paymentsConnectedAt: true },
          }),
      }
    );
  }
  return serviceInstance;
}

export function setOwnerGameService(service: OwnerGameService): void {
  serviceInstance = service;
}

function ownerId(req: AuthRequest): string {
  if (!req.ownerAccountId) {
    throw new UnauthorizedError('Owner account ID not found');
  }
  return req.ownerAccountId;
}

router.get(
  '/direct-streams/:id/games',
  requireOwnerAuth,
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const games = await getService().list(req.params.id!, ownerId(req));
        res.json({ games });
      } catch (error) {
        next(error);
      }
    })();
  }
);

router.post(
  '/direct-streams/:id/games',
  requireOwnerAuth,
  forbidManagerMoneyFields,
  validateRequest({ body: CreateOwnerGameSchema }),
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const body = CreateOwnerGameSchema.parse(req.body);
        const game = await getService().create(req.params.id!, ownerId(req), body);
        logger.info(
          { gameId: game.id, eventSlug: game.eventSlug, ownerAccountId: req.ownerAccountId },
          'Owner created game'
        );
        res.status(201).json({ game });
      } catch (error) {
        next(error);
      }
    })();
  }
);

router.patch(
  '/direct-streams/:id/games/:gameId',
  requireOwnerAuth,
  forbidManagerMoneyFields,
  validateRequest({ body: UpdateOwnerGameSchema }),
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const body = UpdateOwnerGameSchema.parse(req.body);
        const game = await getService().update(
          req.params.id!,
          req.params.gameId!,
          ownerId(req),
          body
        );
        res.json({ game });
      } catch (error) {
        next(error);
      }
    })();
  }
);

router.post(
  '/direct-streams/:id/games/:gameId/archive',
  requireOwnerAuth,
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const id = req.params.id;
        const gameId = req.params.gameId;
        if (!id || !gameId) {
          throw new NotFoundError('Game not found');
        }
        const game = await getService().archive(id, gameId, ownerId(req));
        res.json({ game });
      } catch (error) {
        next(error);
      }
    })();
  }
);

export function createOwnersDirectStreamEventsRouter(): Router {
  return router;
}

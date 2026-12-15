/**
 * Owner portal: a team page's season pass.
 *
 * - GET /api/owners/direct-streams/:id/season-pass  — the settings (Owners and Managers)
 * - PUT /api/owners/direct-streams/:id/season-pass  — save them (Owners only)
 *
 * What a pass costs is an Owner's call, and it can only be turned on once the coach can take
 * payments. See lib/season-pass for what a pass opens and how credit works.
 */

import express, { type Router } from 'express';

import { NotFoundError, UnauthorizedError } from '../lib/errors';
import { logger } from '../lib/logger';
import { assertPaymentsReadyForPaywall } from '../lib/payments-readiness';
import { prisma } from '../lib/prisma';
import { SeasonPassSettingsSchema, saveSeasonPass, seasonPassSettingsView } from '../lib/season-pass';
import { requireOwnerAuth, requireOwnerLevel, type AuthRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';

const SEASON_SELECT = {
  id: true,
  seasonPassEnabled: true,
  seasonPassPriceInCents: true,
  seasonStartsAt: true,
  seasonEndsAt: true,
  seasonLabel: true,
} as const;

async function ownedTeamPage(id: string, ownerAccountId: string | undefined) {
  if (!ownerAccountId) throw new UnauthorizedError('Owner account ID not found');
  const page = await prisma.directStream.findFirst({ where: { id, ownerAccountId }, select: SEASON_SELECT });
  if (!page) throw new NotFoundError('Team page not found');
  return page;
}

const router = express.Router();

router.get('/direct-streams/:id/season-pass', requireOwnerAuth, (req: AuthRequest, res, next) => {
  void (async () => {
    try {
      const page = await ownedTeamPage(req.params.id!, req.ownerAccountId);
      res.json(seasonPassSettingsView(page));
    } catch (error) {
      next(error);
    }
  })();
});

router.put(
  '/direct-streams/:id/season-pass',
  requireOwnerAuth,
  requireOwnerLevel,
  validateRequest({ body: SeasonPassSettingsSchema }),
  (req: AuthRequest, res, next) => {
    void (async () => {
      try {
        const page = await ownedTeamPage(req.params.id!, req.ownerAccountId);
        const input = SeasonPassSettingsSchema.parse(req.body);

        if (input.enabled) {
          const owner = await prisma.ownerAccount.findUnique({
            where: { id: req.ownerAccountId! },
            select: { marketplaceSellerKey: true, paymentsConnectedAt: true },
          });
          if (owner) assertPaymentsReadyForPaywall(owner, true, input.priceInCents ?? 0);
        }

        const { stream, extendedPasses } = await saveSeasonPass(prisma, page, input);
        logger.info({ teamPageId: page.id, enabled: input.enabled, extendedPasses }, 'Owner saved the season pass');
        res.json({ ...seasonPassSettingsView(stream), extendedPasses });
      } catch (error) {
        next(error);
      }
    })();
  },
);

export function createOwnersSeasonPassRouter(): Router {
  return router;
}

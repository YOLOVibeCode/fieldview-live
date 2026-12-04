/**
 * Platform settings (super admin): FieldView's fee on each sale, and per-coach overrides.
 *
 *   GET   /api/admin/config                          any admin   → { platformFeeBps, maxPlatformFeeBps, updatedAt }
 *   PATCH /api/admin/config                          super admin { platformFeeBps }
 *   GET   /api/admin/config/owner-fee?email=         super admin → the coach's override and effective fee
 *   PUT   /api/admin/config/owners/:ownerId/fee      super admin { platformFeeBps: number | null }
 *   GET   /api/public/platform-fee                   public      → { platformFeeBps } (for page labels)
 */

import { MAX_PLATFORM_FEE_BPS, zPlatformFeeBps } from '@fieldview/data-model';
import express, { type Router } from 'express';
import { z } from 'zod';

import { NotFoundError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { requireAdminAuth, requireSuperAdmin } from '../middleware/adminAuth';
import { auditLog } from '../middleware/auditLog';
import type { AuthRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import { platformFees, type IPlatformFeeReader, type IPlatformFeeWriter } from '../services/PlatformFeeService';

const UpdateConfigSchema = z.object({ platformFeeBps: zPlatformFeeBps() }).strict();
const OwnerFeeSchema = z.object({ platformFeeBps: zPlatformFeeBps().nullable() }).strict();
const OwnerLookupSchema = z.object({ email: z.string().trim().email() });

type Fees = IPlatformFeeReader & IPlatformFeeWriter;

export function createAdminConfigRouter(fees: Fees = platformFees): Router {
  const router = express.Router();

  router.get('/', requireAdminAuth, (_req, res, next) => {
    fees
      .getConfig()
      .then((config) => res.json({ ...config, maxPlatformFeeBps: MAX_PLATFORM_FEE_BPS }))
      .catch(next);
  });

  router.patch(
    '/',
    requireAdminAuth,
    requireSuperAdmin,
    validateRequest({ body: UpdateConfigSchema }),
    auditLog({ actionType: 'platform_fee_update', targetType: 'config', targetId: 'platform_fee' }),
    (req: AuthRequest, res, next) => {
      const { platformFeeBps } = req.body as z.infer<typeof UpdateConfigSchema>;
      fees
        .setDefaultFeeBps(platformFeeBps, req.adminUserId as string)
        .then((config) => res.json({ ...config, maxPlatformFeeBps: MAX_PLATFORM_FEE_BPS }))
        .catch(next);
    },
  );

  router.get(
    '/owner-fee',
    requireAdminAuth,
    requireSuperAdmin,
    validateRequest({ query: OwnerLookupSchema }),
    (req, res, next) => {
      void (async () => {
        const email = String(req.query.email).trim();
        const insensitive = { equals: email, mode: 'insensitive' as const };
        const owner = await prisma.ownerAccount.findFirst({
          where: { OR: [{ contactEmail: insensitive }, { users: { some: { email: insensitive } } }] },
          select: { id: true, name: true, contactEmail: true, platformFeeBpsOverride: true },
        });
        if (!owner) throw new NotFoundError('No coach account with that email');
        res.json({
          ownerAccountId: owner.id,
          name: owner.name,
          contactEmail: owner.contactEmail,
          overrideBps: owner.platformFeeBpsOverride,
          effectiveBps: owner.platformFeeBpsOverride ?? (await fees.getDefaultFeeBps()),
        });
      })().catch(next);
    },
  );

  router.put(
    '/owners/:ownerAccountId/fee',
    requireAdminAuth,
    requireSuperAdmin,
    validateRequest({ body: OwnerFeeSchema }),
    auditLog({ actionType: 'owner_platform_fee_update', targetType: 'ownerAccountId' }),
    (req, res, next) => {
      void (async () => {
        const { platformFeeBps } = req.body as z.infer<typeof OwnerFeeSchema>;
        const ownerAccountId = req.params.ownerAccountId;
        await fees.setOwnerOverride(ownerAccountId, platformFeeBps);
        res.json({ ownerAccountId, overrideBps: platformFeeBps, effectiveBps: await fees.feeBpsForOwner(ownerAccountId) });
      })().catch(next);
    },
  );

  return router;
}

export function createPublicPlatformFeeRouter(fees: IPlatformFeeReader = platformFees): Router {
  const router = express.Router();
  router.get('/platform-fee', (_req, res, next) => {
    fees
      .getDefaultFeeBps()
      .then((platformFeeBps) => res.json({ platformFeeBps }))
      .catch(next);
  });
  return router;
}

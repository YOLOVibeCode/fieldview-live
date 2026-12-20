/**
 * Announcements from FieldView to everyone using the app.
 *
 *   GET  /api/admin/announcements           any admin    → { announcements: [...] } newest first
 *   POST /api/admin/announcements           super admin  { message, hours: number | null } → the new one (201)
 *   POST /api/admin/announcements/:id/end   super admin  → the ended one
 *   GET  /api/public/announcements          public       → { announcements: [...] } the ones to show now
 *
 * Pages read the public list about once a minute, so a new announcement reaches
 * everyone within a minute and an ended one disappears as fast.
 */

import express, { type Router } from 'express';
import { z } from 'zod';

import { requireAdminAuth, requireSuperAdmin } from '../middleware/adminAuth';
import { auditLog } from '../middleware/auditLog';
import type { AuthRequest } from '../middleware/auth';
import { validateRequest } from '../middleware/validation';
import {
  ANNOUNCEMENT_MAX_HOURS,
  ANNOUNCEMENT_MAX_LENGTH,
  announcements,
  type IAnnouncementReader,
  type IAnnouncementWriter,
} from '../services/AnnouncementService';

const CreateSchema = z
  .object({
    message: z.string().trim().min(1, 'Write the announcement first.').max(ANNOUNCEMENT_MAX_LENGTH),
    /** How long to show it; null = until a super admin ends it. */
    hours: z.number().int().min(1).max(ANNOUNCEMENT_MAX_HOURS).nullable(),
  })
  .strict();

const IdSchema = z.object({ id: z.string().uuid() });

type Announcements = IAnnouncementReader & IAnnouncementWriter;

export function createAdminAnnouncementsRouter(service: Announcements = announcements): Router {
  const router = express.Router();

  router.get('/', requireAdminAuth, (_req, res, next) => {
    service
      .listRecent()
      .then((list) => res.json({ announcements: list, maxLength: ANNOUNCEMENT_MAX_LENGTH, maxHours: ANNOUNCEMENT_MAX_HOURS }))
      .catch(next);
  });

  router.post(
    '/',
    requireAdminAuth,
    requireSuperAdmin,
    validateRequest({ body: CreateSchema }),
    auditLog({ actionType: 'announcement_create', targetType: 'announcement' }),
    (req: AuthRequest, res, next) => {
      const { message, hours } = req.body as z.infer<typeof CreateSchema>;
      service
        .create({ message, hours, adminAccountId: req.adminUserId as string })
        .then((created) => res.status(201).json(created))
        .catch(next);
    },
  );

  router.post(
    '/:id/end',
    requireAdminAuth,
    requireSuperAdmin,
    validateRequest({ params: IdSchema }),
    auditLog({ actionType: 'announcement_end', targetType: 'id' }),
    (req, res, next) => {
      service
        .end(req.params.id)
        .then((ended) => res.json(ended))
        .catch(next);
    },
  );

  return router;
}

export function createPublicAnnouncementsRouter(service: IAnnouncementReader = announcements): Router {
  const router = express.Router();
  router.get('/announcements', (_req, res, next) => {
    service
      .listActive()
      .then((list) => {
        res.setHeader('Cache-Control', 'public, max-age=15');
        res.json({ announcements: list });
      })
      .catch(next);
  });
  return router;
}

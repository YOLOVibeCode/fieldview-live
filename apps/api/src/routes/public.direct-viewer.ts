/**
 * Direct Stream Viewer Routes (unlock + viewer identity)
 *
 * Handles viewer unlock flow for direct streams with chat.
 */

import express, { type Router } from 'express';
import { z } from 'zod';

import { BadRequestError, ConflictError, NotFoundError, ForbiddenError, UnauthorizedError } from '../lib/errors';
import { streamAccessCredentials } from '../lib/stream-entitlement';
import { prisma } from '../lib/prisma';
import { validateRequest } from '../middleware/validation';
import { generateViewerToken, formatDisplayName } from '../lib/viewer-jwt';
import { logger } from '../lib/logger';
import { sendEmail, renderRegistrationEmail } from '../lib/email';
import { createAutoRegistrationService } from '../services/auto-registration.implementations';
import type { AutoRegisterRequest, AutoRegisterResponse } from '../services/auto-registration.interfaces';
import { ensureGameForDirectStream } from '../lib/ensure-game';
import { parseDirectKey, rewriteHierarchicalPublicDirectPath } from '../lib/direct-slug';

const router = express.Router();
router.use(rewriteHierarchicalPublicDirectPath);

const UnlockViewerSchema = z.object({
  email: z.string().email(),
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  wantsReminders: z.boolean().optional().default(true),
});

const AutoRegisterSchema = z.object({
  directStreamSlug: z.string().min(1),
  viewerIdentityId: z.string().min(1),
});

/**
 * POST /api/public/direct/:slug/viewer/unlock
 *
 * Unlock a direct stream for a viewer by creating/updating their identity.
 * Returns a viewer JWT token scoped to the gameId for chat + stream access.
 * 
 * Resilient design: Auto-creates Game record if missing.
 */
router.post(
  '/direct/:slug/viewer/unlock',
  validateRequest({ body: UnlockViewerSchema }),
  (req, res, next) => {
    void (async () => {
      try {
        const { slug } = req.params;
        if (!slug) {
          throw new BadRequestError('Slug is required');
        }

        const { parentSlug, eventSlug } = parseDirectKey(slug);
        const body = req.body as z.infer<typeof UnlockViewerSchema>;

        // Get DirectStream first (needed for email notifications AND Game auto-creation)
        const directStream = await prisma.directStream.findUnique({
          where: { slug: parentSlug },
          select: {
            id: true,
            title: true,
            ownerAccountId: true,
            scheduledStartAt: true,
            priceInCents: true,
          },
        });

        if (!directStream) {
          throw new BadRequestError('Stream not found. Please check the URL.');
        }

        if (eventSlug) {
          const event = await prisma.directStreamEvent.findUnique({
            where: {
              directStreamId_eventSlug: {
                directStreamId: directStream.id,
                eventSlug,
              },
            },
          });
          if (!event) {
            throw new NotFoundError('Stream event not found');
          }
        }

        // Ensure Game exists (resilient - creates if missing)
        const gameId = await ensureGameForDirectStream(parentSlug, directStream);

        // Get full DirectStream for email (with all fields)
        const directStreamFull = await prisma.directStream.findUnique({
          where: { slug: parentSlug },
        });

        // Upsert viewer identity
        const viewer = await prisma.viewerIdentity.upsert({
          where: { email: body.email.toLowerCase().trim() },
          update: {
            firstName: body.firstName,
            lastName: body.lastName,
            lastSeenAt: new Date(),
            wantsReminders: body.wantsReminders ?? true,
          },
          create: {
            email: body.email.toLowerCase().trim(),
            firstName: body.firstName,
            lastName: body.lastName,
            lastSeenAt: new Date(),
            wantsReminders: body.wantsReminders ?? true,
          },
        });

        const existingRegistration = await prisma.directStreamRegistration.findUnique({
          where: {
            directStreamId_viewerIdentityId: {
              directStreamId: directStream.id,
              viewerIdentityId: viewer.id,
            },
          },
          select: { id: true },
        });

        let isNewRegistration = false;
        if (!existingRegistration) {
          try {
            await prisma.directStreamRegistration.create({
              data: {
                directStreamId: directStream.id,
                viewerIdentityId: viewer.id,
                wantsReminders: viewer.wantsReminders,
              },
            });
            isNewRegistration = true;
          } catch (error) {
            const code =
              typeof error === 'object' && error !== null && 'code' in error
                ? (error as { code: unknown }).code
                : undefined;
            if (code !== 'P2002') {
              throw error;
            }
          }
        }

        if (isNewRegistration && directStreamFull && viewer.wantsReminders) {
          const appUrl = (process.env.APP_URL || 'https://fieldview.live').replace(/\/$/, '');
          const streamUrl = `${appUrl}/direct/${slug}`;

          try {
            const html = renderRegistrationEmail({
              firstName: viewer.firstName || 'Viewer',
              streamTitle: directStreamFull.title,
              streamUrl,
              scheduledStartAt: directStreamFull.scheduledStartAt || undefined,
            });

            void sendEmail({
              to: viewer.email,
              subject: `You're registered for ${directStreamFull.title}`,
              html,
            }).catch((emailError: unknown) => {
              logger.error({ emailError, viewerId: viewer.id }, 'Failed to send registration email');
            });
          } catch (emailError) {
            logger.error({ emailError, viewerId: viewer.id }, 'Failed to send registration email');
          }
        }

        // Format display name for privacy
        const displayName = formatDisplayName(body.firstName, body.lastName);

        // Generate viewer token
        const viewerToken = generateViewerToken({
          viewerId: viewer.id,
          gameId,
          slug,
          displayName,
        });

        logger.info(
          { viewerId: viewer.id, gameId, slug, displayName },
          'Viewer unlocked direct stream'
        );

        res.json({
          viewerToken,
          viewer: {
            id: viewer.id,
            email: viewer.email,
            displayName,
          },
          gameId,
        });
      } catch (error) {
        next(error);
      }
    })();
  }
);

/**
 * POST /api/public/direct/viewer/auto-register
 *
 * Auto-register an existing viewer for a new direct stream.
 * Used for cross-stream authentication - if a viewer is already registered
 * on one stream, they can be automatically registered on other streams.
 */
router.post(
  '/direct/viewer/auto-register',
  validateRequest({ body: AutoRegisterSchema }),
  (req, res, next) => {
    void (async () => {
      try {
        const body = req.body as AutoRegisterRequest;

        // Create auto-registration service
        const autoRegService = createAutoRegistrationService(prisma);

        // Auto-register viewer
        const result = await autoRegService.autoRegister(
          body.directStreamSlug,
          body.viewerIdentityId
        );

        // Format response
        const response: AutoRegisterResponse = {
          registration: {
            id: result.registration.id,
            directStreamId: result.registration.directStreamId,
            viewerIdentityId: result.registration.viewerIdentityId,
            registeredAt: result.registration.registeredAt.toISOString(),
            accessToken: null, // No longer storing access tokens in DB
            viewerIdentity: {
              id: result.registration.viewerIdentity.id,
              email: result.registration.viewerIdentity.email,
              firstName: result.registration.viewerIdentity.firstName,
              lastName: result.registration.viewerIdentity.lastName,
            },
          },
          isNewRegistration: result.isNewRegistration,
        };

        logger.info(
          {
            streamSlug: body.directStreamSlug,
            viewerIdentityId: body.viewerIdentityId,
            isNewRegistration: result.isNewRegistration,
          },
          'Viewer auto-registered for stream'
        );

        // Return 201 for new registration, 200 for existing
        res.status(result.isNewRegistration ? 201 : 200).json(response);
      } catch (error) {
        next(error);
      }
    })();
  }
);

/**
 * POST /api/public/direct/:slug/viewer/anonymous-token
 *
 * Issue a viewer JWT for an anonymous user.
 * Requires allowAnonymousChat to be enabled on the stream.
 * Creates a synthetic ViewerIdentity with an auto-assigned guest name.
 */
const AnonymousTokenSchema = z.object({
  sessionId: z.string().min(1).max(64),
  displayName: z.string().min(1).max(50).optional(),
});

router.post(
  '/direct/:slug/viewer/anonymous-token',
  validateRequest({ body: AnonymousTokenSchema }),
  (req, res, next) => {
    void (async () => {
      try {
        const { slug } = req.params;
        if (!slug) {
          throw new BadRequestError('Slug is required');
        }

        const body = req.body as z.infer<typeof AnonymousTokenSchema>;

        const directStream = await prisma.directStream.findUnique({
          where: { slug },
          select: {
            id: true,
            title: true,
            ownerAccountId: true,
            scheduledStartAt: true,
            priceInCents: true,
            allowAnonymousChat: true,
          },
        });

        if (!directStream) {
          throw new BadRequestError('Stream not found');
        }

        if (!directStream.allowAnonymousChat) {
          throw new ForbiddenError('Anonymous chat is not enabled for this stream');
        }

        const gameId = await ensureGameForDirectStream(slug, directStream);

        // Generate guest name from sessionId hash if no displayName provided
        const guestCode = body.sessionId.slice(-4).toUpperCase();
        const displayName = body.displayName || `Guest ${guestCode}`;

        // Upsert anonymous ViewerIdentity with synthetic email
        const anonEmail = `anon-${body.sessionId}@guest.fieldview.live`;
        const viewer = await prisma.viewerIdentity.upsert({
          where: { email: anonEmail },
          create: {
            email: anonEmail,
            firstName: displayName,
            lastName: '',
            wantsReminders: false,
          },
          update: {
            firstName: displayName,
            lastSeenAt: new Date(),
          },
        });

        const viewerToken = generateViewerToken({
          viewerId: viewer.id,
          gameId,
          slug,
          displayName,
        });

        logger.info(
          { viewerId: viewer.id, gameId, slug, displayName, anonymous: true },
          'Anonymous viewer token issued'
        );

        res.json({
          viewerToken,
          viewer: { id: viewer.id, displayName },
          gameId,
        });
      } catch (error) {
        next(error);
      }
    })();
  }
);

/**
 * POST /api/public/direct/:slug/viewer/from-entitlement   (header x-fieldview-access)
 *
 * One sign-up after paying: the buyer gave their name and email at checkout, so the
 * paid entitlement signs them in to chat and the scoreboard without a second form.
 * Returns the same shape as /viewer/unlock. 409 when checkout had no name (the page
 * then shows the usual sign-up form).
 */
router.post('/direct/:slug/viewer/from-entitlement', (req, res, next) => {
  void (async () => {
    try {
      const { slug } = req.params;
      if (!slug) throw new BadRequestError('Slug is required');
      const { parentSlug, eventSlug } = parseDirectKey(slug);

      const { accessToken } = streamAccessCredentials(req);
      if (!accessToken) throw new UnauthorizedError('A ticket is required.');

      const directStream = await prisma.directStream.findUnique({
        where: { slug: parentSlug },
        select: { id: true, title: true, ownerAccountId: true, scheduledStartAt: true, priceInCents: true },
      });
      if (!directStream) throw new NotFoundError('Stream not found');

      if (eventSlug) {
        const event = await prisma.directStreamEvent.findUnique({
          where: { directStreamId_eventSlug: { directStreamId: directStream.id, eventSlug } },
          select: { id: true },
        });
        if (!event) throw new NotFoundError('Stream event not found');
      }

      const entitlement = await prisma.entitlement.findUnique({
        where: { tokenId: accessToken },
        select: {
          status: true,
          validTo: true,
          purchase: {
            select: {
              directStreamId: true,
              viewer: { select: { id: true, email: true, firstName: true, lastName: true } },
            },
          },
        },
      });
      const valid =
        entitlement?.status === 'active' &&
        entitlement.validTo >= new Date() &&
        entitlement.purchase.directStreamId === directStream.id;
      if (!valid) throw new UnauthorizedError('This ticket is not valid for this game.');

      const viewer = entitlement.purchase.viewer;
      if (!viewer.firstName?.trim()) {
        throw new ConflictError('Enter your name to join the chat.', { reason: 'name_required' });
      }

      const gameId = await ensureGameForDirectStream(parentSlug, directStream);

      try {
        await prisma.directStreamRegistration.create({
          data: { directStreamId: directStream.id, viewerIdentityId: viewer.id, wantsReminders: false },
        });
      } catch (error) {
        const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code: unknown }).code : undefined;
        if (code !== 'P2002') throw error;
      }
      await prisma.viewerIdentity.update({ where: { id: viewer.id }, data: { lastSeenAt: new Date() } });

      const displayName = formatDisplayName(viewer.firstName, viewer.lastName ?? '');
      const viewerToken = generateViewerToken({ viewerId: viewer.id, gameId, slug, displayName });

      logger.info({ viewerId: viewer.id, gameId, slug }, 'Paid viewer signed in from entitlement');

      res.json({
        viewerToken,
        viewer: { id: viewer.id, email: viewer.email, displayName, firstName: viewer.firstName, lastName: viewer.lastName ?? '' },
        gameId,
      });
    } catch (error) {
      next(error);
    }
  })();
});

export function createDirectViewerRouter(): Router {
  return router;
}


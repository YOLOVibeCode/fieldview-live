import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { validateAdminToken } from '../middleware/admin-jwt';
import { generateViewerToken } from '../lib/viewer-jwt';
import { verifyToken } from '../lib/jwt';
import { ensureGameForDirectStream } from '../lib/ensure-game';
import { getChatPubSub } from '../lib/chat-pubsub';
import { chatRoomKey, type ChatRoom } from '../lib/chat-room';
import { NotFoundError, BadRequestError, UnauthorizedError, AppError } from '../lib/errors';
import {
  SavePaymentMethodSchema,
  GetPaymentMethodsQuerySchema,
  DirectStreamCheckoutSchema,  // 🆕
  inferStreamProvider,
  extractMuxPlaybackId,
  sportRegistry,
  seedClockSeconds,
  zListPriceInCentsOptional,
} from '@fieldview/data-model';
// 🆕 Payment service dependencies
import { PaymentService } from '../services/PaymentService';
import { GameRepository } from '../repositories/implementations/GameRepository';
import { ViewerIdentityRepository } from '../repositories/implementations/ViewerIdentityRepository';
import { PurchaseRepository } from '../repositories/implementations/PurchaseRepository';
import { EntitlementRepository } from '../repositories/implementations/EntitlementRepository';
import { WatchLinkRepository } from '../repositories/implementations/WatchLinkRepository';
import {
  assertPaymentsReadyForPaywallChange,
  getOwnerPaymentsReadiness,
} from '../lib/payments-readiness';
import { resolvePaywall } from '../lib/paywall-state';
import { assertOwnerMayChangePayments, ownerLoginForStream } from '../lib/owner-stream-access';
import { checkStreamAccess, streamAccessCredentials } from '../lib/stream-entitlement';
import { claimWatchLinkSend, emailDirectWatchLink, findActiveDirectEntitlement } from '../lib/direct-watch-link';
import { findActiveSeasonPass, seasonPassOffer } from '../lib/season-pass';
import { accessLinkRateLimit } from '../middleware/rateLimit';
import { parseDirectKey, rewriteHierarchicalDirectPath } from '../lib/direct-slug';
import { resolveMuxStreamType } from '../lib/mux-stream-type';

const router = Router();
router.use(rewriteHierarchicalDirectPath);

// 🆕 Lazy initialization for PaymentService
let paymentServiceInstance: PaymentService | null = null;

function getPaymentService(): PaymentService {
  if (!paymentServiceInstance) {
    const gameRepo = new GameRepository(prisma);
    const viewerIdentityRepo = new ViewerIdentityRepository(prisma);
    const purchaseRepo = new PurchaseRepository(prisma);
    const entitlementRepo = new EntitlementRepository(prisma);
    const watchLinkRepo = new WatchLinkRepository(prisma);
    paymentServiceInstance = new PaymentService(
      gameRepo,
      viewerIdentityRepo,
      viewerIdentityRepo,
      purchaseRepo,
      purchaseRepo,
      entitlementRepo,
      entitlementRepo,
      watchLinkRepo
    );
  }
  return paymentServiceInstance;
}

// GET /api/direct/:slug/bootstrap - Get bootstrap data for direct stream page
router.get(
  '/:slug/bootstrap',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        
        if (!slug) {
          throw new BadRequestError('Slug is required');
        }

        const { key, parentSlug, eventSlug } = parseDirectKey(slug);
        
        let directStream: any;
        let directStreamEvent: any = null;
        let isEvent = false;

        if (eventSlug) {
          const parent = await prisma.directStream.findUnique({
            where: { slug: parentSlug },
            include: { game: { include: { streamSource: true } } },
          });
          if (!parent) {
            throw new NotFoundError('Stream not found');
          }
          directStreamEvent = await prisma.directStreamEvent.findUnique({
            where: {
              directStreamId_eventSlug: {
                directStreamId: parent.id,
                eventSlug,
              },
            },
          });
          if (!directStreamEvent) {
            throw new NotFoundError('Stream event not found');
          }
          directStream = parent;
          isEvent = true;
          logger.info({ parentSlug, eventSlug }, 'Found DirectStreamEvent');
        } else {
          directStream = await prisma.directStream.findUnique({
            where: { slug: key },
            include: { game: { include: { streamSource: true } } },
          });
        }

        // Check if stream is deleted or archived
        if (directStream && directStream.status !== 'active') {
          return res.status(410).json({ 
            error: 'Stream not available',
            status: directStream.status,
            message: directStream.status === 'archived' 
              ? 'This stream has been archived' 
              : 'This stream has been deleted'
          });
        }

        // AUTO-HEAL: If DirectStream exists but has no gameId, try to link an existing Game
        if (directStream && !directStream.gameId) {
          const existingGame = await prisma.game.findFirst({
            where: { title: `Direct Stream: ${slug}` },
            select: { id: true },
          });

          if (existingGame) {
            // Link the existing Game to the DirectStream
            directStream = await prisma.directStream.update({
              where: { slug: isEvent ? directStream.slug : key },
              data: { gameId: existingGame.id },
              include: { game: { include: { streamSource: true } } },
            });
            logger.info({ slug, gameId: existingGame.id }, 'Auto-linked existing Game to DirectStream');
          }
        }

        // A page exists only when its owner (or a super admin) created it. Opening an
        // unknown address must not create one under somebody else's account.
        if (!directStream) {
          throw new NotFoundError('Stream not found');
        }

        // Use event-specific stream URL if available, otherwise parent's
        const effectiveStreamUrl = (isEvent && directStreamEvent?.streamUrl) ? directStreamEvent.streamUrl : directStream.streamUrl;

        // Resolve stream provider metadata from StreamSource or URL inference
        const streamSource = directStream.game?.streamSource ?? null;
        const knownProviders = ['mux_managed', 'byo_hls', 'byo_rtmp', 'external_embed'];
        const rawType = streamSource?.type;
        const hasEventOverride = isEvent && directStreamEvent?.streamUrl;
        const streamProvider = hasEventOverride
          ? inferStreamProvider(effectiveStreamUrl)
          : (rawType && knownProviders.includes(rawType)) ? rawType : (rawType ? 'unknown' : inferStreamProvider(effectiveStreamUrl));
        const muxPlaybackId = hasEventOverride
          ? extractMuxPlaybackId(effectiveStreamUrl)
          : (streamSource?.muxPlaybackId ?? extractMuxPlaybackId(effectiveStreamUrl));
        const protectionLevel = streamSource?.protectionLevel ?? (muxPlaybackId ? 'moderate' : 'none');

        // 🔒 Paywall enforcement (server-side): never hand the playable URL — or,
        // for Mux, the playback id, which alone unlocks the stream via
        // https://stream.mux.com/<id>.m3u8 — to a caller without proof of payment
        // (the entitlement token header) or the stream admin's JWT. Fails closed.
        let deliverStreamUrl: string | null = effectiveStreamUrl ?? null;
        let deliverMuxPlaybackId: string | null = muxPlaybackId ?? null;
        let streamLocked = false;
        // A game decides for itself whether it is paid; it follows the team page where it says nothing.
        const paywall = resolvePaywall({ stream: directStream, event: isEvent ? directStreamEvent : null });
        if (paywall.active) {
          const access = await checkStreamAccess(
            directStream,
            streamAccessCredentials(req),
            isEvent ? directStreamEvent : null,
          );
          if (!access.granted) {
            deliverStreamUrl = null;
            deliverMuxPlaybackId = null;
            streamLocked = true;
          }
        }

        const ownerPaymentsFields = await prisma.ownerAccount.findUnique({
          where: { id: directStream.ownerAccountId },
          select: {
            marketplaceSellerKey: true,
            paymentsConnectedAt: true,
          },
        });
        const ownerReady = ownerPaymentsFields ? getOwnerPaymentsReadiness(ownerPaymentsFields).ready : false;
        const paymentsReady = !paywall.active || ownerReady;
        // The team page's season pass, sold here and on every game, while the coach can take payments.
        const seasonPass = ownerReady ? seasonPassOffer(directStream) : null;

        const responseData: any = {
          slug: isEvent ? key : directStream.slug,
          parentSlug: isEvent ? directStream.slug : undefined,
          directStreamId: directStream.id,
          gameId: directStream.gameId,
          streamUrl: deliverStreamUrl,
          streamLocked,
          chatEnabled: isEvent ? (directStreamEvent?.chatEnabled ?? directStream.chatEnabled) : directStream.chatEnabled,
          title: isEvent && directStreamEvent?.title ? directStreamEvent.title : directStream.title,
          paywallEnabled: paywall.active,
          priceInCents: paywall.priceInCents,
          paywallScope: paywall.scope,
          paymentsReady,
          seasonPass,
          paywallMessage: paywall.message,
          allowSavePayment: directStream.allowSavePayment,
          scoreboardEnabled: isEvent ? (directStreamEvent?.scoreboardEnabled ?? directStream.scoreboardEnabled) : directStream.scoreboardEnabled,
          scoreboardHomeTeam: isEvent
            ? (directStreamEvent?.scoreboardHomeTeam ?? directStream.scoreboardHomeTeam)
            : directStream.scoreboardHomeTeam,
          scoreboardAwayTeam: isEvent
            ? (directStreamEvent?.scoreboardAwayTeam ?? directStream.scoreboardAwayTeam)
            : directStream.scoreboardAwayTeam,
          scoreboardHomeColor: isEvent
            ? (directStreamEvent?.scoreboardHomeColor ?? directStream.scoreboardHomeColor)
            : directStream.scoreboardHomeColor,
          scoreboardAwayColor: isEvent
            ? (directStreamEvent?.scoreboardAwayColor ?? directStream.scoreboardAwayColor)
            : directStream.scoreboardAwayColor,
          welcomeMessage: directStream.welcomeMessage,
          // Scheduling & reminders (event-specific if available)
          scheduledStartAt: isEvent && directStreamEvent?.scheduledStartAt ? directStreamEvent.scheduledStartAt : directStream.scheduledStartAt,
          sendReminders: directStream.sendReminders,
          reminderMinutes: directStream.reminderMinutes,
          // Viewer editing permissions
          allowViewerScoreEdit: directStream.allowViewerScoreEdit,
          allowViewerNameEdit: directStream.allowViewerNameEdit,
          allowViewerReporting: directStream.allowViewerReporting,
          eventConfirmThreshold: directStream.eventConfirmThreshold,
          sport: directStream.sport,
          // Anonymous feature flags
          allowAnonymousChat: directStream.allowAnonymousChat,
          allowAnonymousScoreEdit: directStream.allowAnonymousScoreEdit,
          // Stream provider metadata (for player selection). streamProvider /
          // protectionLevel are non-secret labels and stay; muxPlaybackId is
          // gated above (it is sufficient to play the stream).
          streamProvider,
          muxPlaybackId: deliverMuxPlaybackId,
          protectionLevel,
          // Mux stream type: live:dvr when the game is actively live, on-demand otherwise.
          // This activates Mux DVR mode (Go Live button + seekable live buffer).
          muxStreamType: resolveMuxStreamType(
            streamProvider,
            directStream.game?.state
          ),
        };

        return res.json(responseData);
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to get bootstrap data');
        next(error);
      }
    })();
  }
);

// POST /api/direct/:slug/unlock-admin - Unlock admin panel with password or owner JWT, return JWT
router.post(
  '/:slug/unlock-admin',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        
        if (!slug) {
          throw new BadRequestError('Slug is required');
        }

        const { parentSlug, eventSlug } = parseDirectKey(slug);
        const authSlug = parentSlug;

        // Find the DirectStream record (include fields needed for ensureGame)
        const directStream = await prisma.directStream.findUnique({
          where: { slug: authSlug },
          select: {
            id: true,
            title: true,
            adminPassword: true,
            ownerAccountId: true,
            scheduledStartAt: true,
            priceInCents: true,
            gameId: true,
          },
        });

        if (!directStream) {
          throw new NotFoundError('Stream not found');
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

        // Optional: accept OwnerUser JWT as alternative to password
        const authHeader = req.headers.authorization;
        if (authHeader?.startsWith('Bearer ')) {
          const ownerToken = authHeader.substring(7);
          const payload = verifyToken(ownerToken);
          // An active login on this page's account opens the panel without the password.
          // A removed login, or one on another account, falls through to the password.
          const login =
            payload?.ownerAccountId && payload.ownerAccountId === directStream.ownerAccountId
              ? await ownerLoginForStream(payload.email, directStream.ownerAccountId)
              : null;
          if (login) {
            const jwtSecret = process.env.JWT_SECRET;
            if (!jwtSecret) {
              logger.error('JWT_SECRET not configured');
              throw new AppError('INTERNAL_ERROR', 'Server configuration error', 500);
            }
            // Managers run the page; only Owners may change what viewers pay.
            const isOwner = login.level === 'owner';
            const token = jwt.sign(
              { slug: authSlug, role: 'admin', via: isOwner ? 'owner' : 'manager', ownerEmail: login.email },
              jwtSecret,
              { expiresIn: '1h' }
            );
            const adminEmail = `admin@${authSlug}.fieldview.live`;
            const adminDisplayName = `${directStream.title || authSlug} Admin`;
            const gameId = directStream.gameId || await ensureGameForDirectStream(authSlug, directStream);
            const adminViewer = await prisma.viewerIdentity.upsert({
              where: { email: adminEmail },
              create: {
                email: adminEmail,
                firstName: adminDisplayName,
                lastName: '',
                wantsReminders: false,
              },
              update: {
                firstName: adminDisplayName,
                lastSeenAt: new Date(),
              },
            });
            const viewerToken = generateViewerToken({
              viewerId: adminViewer.id,
              gameId,
              slug: authSlug,
              displayName: adminDisplayName,
              coach: true,
            });
            return res.json({
              token,
              viewerToken,
              viewerId: adminViewer.id,
              displayName: adminDisplayName,
              gameId,
              canEditPayments: isOwner,
            });
          }
        }

        // Fall back to password
        const schema = z.object({
          password: z.string().min(1, 'Password is required'),
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Invalid request', parsed.error.errors);
        }
        const { password } = parsed.data;
        const isValid = await bcrypt.compare(password, directStream.adminPassword);
        if (!isValid) {
          throw new UnauthorizedError('Invalid password');
        }

        // Generate admin JWT token
        const jwtSecret = process.env.JWT_SECRET;
        if (!jwtSecret) {
          logger.error('JWT_SECRET not configured');
          throw new AppError('INTERNAL_ERROR', 'Server configuration error', 500);
        }

        const token = jwt.sign(
          { slug: authSlug, role: 'admin', via: 'password' }, // 🆕 Use parent slug in JWT
          jwtSecret,
          { expiresIn: '1h' }
        );

        // Auto-login admin as viewer: upsert ViewerIdentity + generate viewer JWT
        const adminEmail = `admin@${authSlug}.fieldview.live`;
        const adminDisplayName = `${directStream.title || authSlug} Admin`;

        const gameId = directStream.gameId || await ensureGameForDirectStream(authSlug, directStream);

        const adminViewer = await prisma.viewerIdentity.upsert({
          where: { email: adminEmail },
          create: {
            email: adminEmail,
            firstName: adminDisplayName,
            lastName: '',
            wantsReminders: false,
          },
          update: {
            firstName: adminDisplayName,
            lastSeenAt: new Date(),
          },
        });

        const viewerToken = generateViewerToken({
          viewerId: adminViewer.id,
          gameId,
          slug: authSlug,
          displayName: adminDisplayName,
          coach: true,
        });

        return res.json({
          token,
          viewerToken,
          viewerId: adminViewer.id,
          displayName: adminDisplayName,
          gameId,
          canEditPayments: false,
        });
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to unlock admin');
        next(error);
      }
    })();
  }
);

// POST /api/direct/:slug/settings - Update admin settings (JWT protected)
router.post(
  '/:slug/settings',
  validateAdminToken, // Middleware validates JWT
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        
        if (!slug) {
          throw new BadRequestError('Slug is required');
        }

        // Validate request body (password no longer required)
        const schema = z.object({
          streamUrl: z.string().url().optional().nullable(),
          chatEnabled: z.boolean().optional(),
          paywallEnabled: z.boolean().optional(),
          priceInCents: zListPriceInCentsOptional(),
          paywallMessage: z.string().max(1000).optional().nullable(),
          allowSavePayment: z.boolean().optional(),
          scoreboardEnabled: z.boolean().optional(),
          scoreboardHomeTeam: z.string().max(50).optional().nullable(),
          scoreboardAwayTeam: z.string().max(50).optional().nullable(),
          scoreboardHomeColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().nullable(),
          scoreboardAwayColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().nullable(),
          // Viewer editing permissions
          allowViewerScoreEdit: z.boolean().optional(),
          allowViewerNameEdit: z.boolean().optional(),
          allowViewerReporting: z.boolean().optional(),
          eventConfirmThreshold: z.number().int().min(0).max(20).optional(),
          sport: z.string().min(1).max(40).optional(),
          // Anonymous feature flags
          allowAnonymousChat: z.boolean().optional(),
          allowAnonymousScoreEdit: z.boolean().optional(),
          welcomeMessage: z.string().max(500).optional().nullable(),
          // Scheduling & reminders
          scheduledStartAt: z.string().datetime().optional().nullable(),
          sendReminders: z.boolean().optional(),
          reminderMinutes: z.number().int().min(1).max(1440).optional(),
        });

        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Invalid request', parsed.error.errors);
        }

        const body = parsed.data;
        const key = slug.toLowerCase();

        // 🆕 Handle hierarchical event slugs (parent/event)
        const parts = key.split('/');
        const authSlug = parts.length === 2 ? parts[0] : key; // Use parent slug for updates

        // Find existing DirectStream (use parent slug for events)
        const existingStream = await prisma.directStream.findUnique({
          where: { slug: authSlug },
        });

        if (!existingStream) {
          throw new NotFoundError('Stream not found');
        }

        // 🆕 If this is an event, check if DirectStreamEvent exists
        let directStreamEvent = null;
        if (parts.length === 2) {
          const [, eventSlug] = parts;
          directStreamEvent = await prisma.directStreamEvent.findUnique({
            where: {
              directStreamId_eventSlug: {
                directStreamId: existingStream.id,
                eventSlug,
              },
            },
          });

          if (!directStreamEvent) {
            throw new NotFoundError('Stream event not found');
          }
        }

        // The paywall the panel showed and sends back. On a game page that is the game's own
        // paywall (or the team page's when the game has none), and changes go to the game.
        const shownPaywall = directStreamEvent
          ? (() => {
              const resolved = resolvePaywall({ stream: existingStream, event: directStreamEvent });
              return {
                paywallEnabled: resolved.active,
                priceInCents: resolved.priceInCents,
                paywallMessage: resolved.message,
              };
            })()
          : {
              paywallEnabled: existingStream.paywallEnabled,
              priceInCents: existingStream.priceInCents,
              paywallMessage: existingStream.paywallMessage,
            };
        const paywallChanged =
          body.paywallEnabled !== undefined && body.paywallEnabled !== shownPaywall.paywallEnabled;
        const priceChanged =
          body.priceInCents !== undefined && body.priceInCents !== shownPaywall.priceInCents;
        const messageChanged =
          body.paywallMessage !== undefined && (body.paywallMessage ?? null) !== (shownPaywall.paywallMessage ?? null);

        // Price and paywall decide what viewers pay the owner, so only an Owner's own login may
        // change them. The page's admin password and Managers run the page itself.
        if (paywallChanged || priceChanged) {
          await assertOwnerMayChangePayments(req.admin, existingStream.ownerAccountId);
        }

        // Build update data (ISP: only update provided fields)
        const parentUpdateData: any = {};
        const eventUpdateData: any = {};
        let eventStreamUrlPin: { streamUrlPinnedAt: Date | null } | null = null;
        
        // 🆕 Event-specific fields (save to DirectStreamEvent if applicable)
        if (directStreamEvent) {
          if (body.streamUrl !== undefined) {
            eventUpdateData.streamUrl = body.streamUrl;
            // A URL a person sets is pinned, so the camera poller leaves it alone;
            // clearing it unpins. Re-sending the URL the page has changes nothing.
            if (!body.streamUrl) {
              eventStreamUrlPin = { streamUrlPinnedAt: null };
            } else if (body.streamUrl !== directStreamEvent.streamUrl) {
              eventStreamUrlPin = { streamUrlPinnedAt: new Date() };
            }
          }
          if (body.scheduledStartAt !== undefined) {
            eventUpdateData.scheduledStartAt = body.scheduledStartAt ? new Date(body.scheduledStartAt) : null;
          }
          if (body.chatEnabled !== undefined) {
            eventUpdateData.chatEnabled = body.chatEnabled;
          }
          if (body.scoreboardEnabled !== undefined) {
            eventUpdateData.scoreboardEnabled = body.scoreboardEnabled;
          }
          // The game's own paywall. Only what changed is written, so saving other settings
          // never pins the team page's price onto the game.
          if (paywallChanged) {
            eventUpdateData.paywallEnabled = body.paywallEnabled;
          }
          if (priceChanged || (paywallChanged && body.paywallEnabled && body.priceInCents !== undefined)) {
            eventUpdateData.priceInCents = body.priceInCents;
          }
          if (messageChanged) {
            eventUpdateData.paywallMessage = body.paywallMessage;
          }
        } else {
          // Parent stream fields
          if (body.streamUrl !== undefined) {
            parentUpdateData.streamUrl = body.streamUrl;
          }
          if (body.scheduledStartAt !== undefined) {
            parentUpdateData.scheduledStartAt = body.scheduledStartAt ? new Date(body.scheduledStartAt) : null;
          }
        }
        
        // The team page's paywall, only when saving from the team page itself.
        if (!directStreamEvent) {
          if (body.paywallEnabled !== undefined) {
            parentUpdateData.paywallEnabled = body.paywallEnabled;
          }
          if (body.priceInCents !== undefined) {
            parentUpdateData.priceInCents = body.priceInCents;
          }
          if (body.paywallMessage !== undefined) {
            parentUpdateData.paywallMessage = body.paywallMessage;
          }
        }
        if (body.allowSavePayment !== undefined) {
          parentUpdateData.allowSavePayment = body.allowSavePayment;
        }
        if (!directStreamEvent && body.chatEnabled !== undefined) {
          parentUpdateData.chatEnabled = body.chatEnabled;
        }
        if (!directStreamEvent && body.scoreboardEnabled !== undefined) {
          parentUpdateData.scoreboardEnabled = body.scoreboardEnabled;
        }
        if (body.scoreboardHomeTeam !== undefined) {
          parentUpdateData.scoreboardHomeTeam = body.scoreboardHomeTeam;
        }
        if (body.scoreboardAwayTeam !== undefined) {
          parentUpdateData.scoreboardAwayTeam = body.scoreboardAwayTeam;
        }
        if (body.scoreboardHomeColor !== undefined) {
          parentUpdateData.scoreboardHomeColor = body.scoreboardHomeColor;
        }
        if (body.scoreboardAwayColor !== undefined) {
          parentUpdateData.scoreboardAwayColor = body.scoreboardAwayColor;
        }
        // Viewer editing permissions
        if (body.allowViewerScoreEdit !== undefined) {
          parentUpdateData.allowViewerScoreEdit = body.allowViewerScoreEdit;
        }
        if (body.allowViewerNameEdit !== undefined) {
          parentUpdateData.allowViewerNameEdit = body.allowViewerNameEdit;
        }
        if (body.allowViewerReporting !== undefined) {
          parentUpdateData.allowViewerReporting = body.allowViewerReporting;
        }
        if (body.eventConfirmThreshold !== undefined) {
          parentUpdateData.eventConfirmThreshold = body.eventConfirmThreshold;
        }
        if (body.sport !== undefined) {
          try {
            sportRegistry.getSport(body.sport);
          } catch {
            throw new BadRequestError(`Unknown sport: ${body.sport}`);
          }
          parentUpdateData.sport = body.sport;
        }
        // Anonymous feature flags
        if (body.allowAnonymousChat !== undefined) {
          parentUpdateData.allowAnonymousChat = body.allowAnonymousChat;
        }
        if (body.allowAnonymousScoreEdit !== undefined) {
          parentUpdateData.allowAnonymousScoreEdit = body.allowAnonymousScoreEdit;
        }
        if (body.welcomeMessage !== undefined) {
          parentUpdateData.welcomeMessage = body.welcomeMessage;
        }
        // Reminders (parent only)
        if (body.sendReminders !== undefined) {
          parentUpdateData.sendReminders = body.sendReminders;
        }
        if (body.reminderMinutes !== undefined) {
          parentUpdateData.reminderMinutes = body.reminderMinutes;
        }

        const ownerPaymentsFields = await prisma.ownerAccount.findUnique({
          where: { id: existingStream.ownerAccountId },
          select: {
            marketplaceSellerKey: true,
            paymentsConnectedAt: true,
          },
        });
        if (ownerPaymentsFields) {
          assertPaymentsReadyForPaywallChange(
            ownerPaymentsFields,
            { paywallEnabled: body.paywallEnabled, priceInCents: body.priceInCents },
            shownPaywall,
          );
        }

        // Update in database
        let updated = null;
        if (Object.keys(parentUpdateData).length > 0) {
          updated = await prisma.directStream.update({
            where: { slug: authSlug },
            data: parentUpdateData,
          });
        } else {
          updated = existingStream;
        }

        // When sport changes, reset the scoreboard clock to the new sport's seed
        if (body.sport !== undefined && body.sport !== existingStream.sport) {
          let seedSeconds = 0;
          try {
            seedSeconds = seedClockSeconds(sportRegistry.getSport(body.sport));
          } catch { /* default 0 */ }

          await prisma.gameScoreboard.updateMany({
            where: { directStreamId: existingStream.id },
            data: {
              clockMode: 'stopped',
              clockSeconds: seedSeconds,
              clockStartedAt: null,
            },
          });
        }
        
        // 🆕 Update event-specific fields if this is an event
        let updatedEvent = null;
        if (directStreamEvent && Object.keys(eventUpdateData).length > 0) {
          updatedEvent = await prisma.directStreamEvent.update({
            where: {
              directStreamId_eventSlug: {
                directStreamId: existingStream.id,
                eventSlug: parts[1],
              },
            },
            data: { ...eventUpdateData, ...eventStreamUrlPin },
          });
        }

        logger.info({ slug, parentUpdates: Object.keys(parentUpdateData), eventUpdates: Object.keys(eventUpdateData) }, 'Direct stream settings updated');

        // What the page now charges: the game's own paywall on a game page, else the team page's.
        const savedPaywall = directStreamEvent
          ? (() => {
              const resolved = resolvePaywall({ stream: updated, event: updatedEvent ?? directStreamEvent });
              return {
                paywallEnabled: resolved.active,
                priceInCents: resolved.priceInCents,
                paywallMessage: resolved.message,
              };
            })()
          : {
              paywallEnabled: updated.paywallEnabled,
              priceInCents: updated.priceInCents,
              paywallMessage: updated.paywallMessage,
            };

        return res.json({
          success: true,
          settings: {
            streamUrl: updatedEvent?.streamUrl ?? updated.streamUrl,
            ...savedPaywall,
            allowSavePayment: updated.allowSavePayment,
            chatEnabled: updatedEvent?.chatEnabled ?? updated.chatEnabled,
            scoreboardEnabled: updatedEvent?.scoreboardEnabled ?? updated.scoreboardEnabled,
            scoreboardHomeTeam: updated.scoreboardHomeTeam,
            scoreboardAwayTeam: updated.scoreboardAwayTeam,
            scoreboardHomeColor: updated.scoreboardHomeColor,
            scoreboardAwayColor: updated.scoreboardAwayColor,
            // 🆕 Viewer editing permissions
            allowViewerScoreEdit: updated.allowViewerScoreEdit,
            allowViewerNameEdit: updated.allowViewerNameEdit,
            welcomeMessage: updated.welcomeMessage,
            // Scheduling & reminders
            scheduledStartAt: updatedEvent?.scheduledStartAt ?? updated.scheduledStartAt,
            sendReminders: updated.sendReminders,
            reminderMinutes: updated.reminderMinutes,
          },
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return next(new BadRequestError('Invalid request', error.errors));
        }
        logger.error({ error, slug: req.params.slug }, 'Failed to update settings');
        next(error);
      }
    })();
  }
);

/**
 * The chat room of a page: the team page's, or one game's. Null when the page (or the
 * game) does not exist, or nobody has signed in to its chat yet (no Game row).
 */
async function chatRoomForPage(parentSlug: string, eventSlug?: string): Promise<ChatRoom | null> {
  const stream = await prisma.directStream.findUnique({
    where: { slug: parentSlug },
    select: { id: true, gameId: true },
  });
  if (!stream?.gameId) return null;
  if (!eventSlug) return { gameId: stream.gameId, eventId: null };
  const event = await prisma.directStreamEvent.findUnique({
    where: { directStreamId_eventSlug: { directStreamId: stream.id, eventSlug } },
    select: { id: true },
  });
  return event ? { gameId: stream.gameId, eventId: event.id } : null;
}

// POST /api/direct/:slug/admin-broadcast - The coach's announcement to everyone on this page (JWT protected).
// On a game page (`team/game`) it reaches that game's viewers; on the team page, the team page's.
const AdminBroadcastSchema = z.object({
  message: z.string().min(1).max(240),
});
router.post(
  '/:slug/admin-broadcast',
  validateAdminToken,
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { key, parentSlug, eventSlug } = parseDirectKey(req.params.slug ?? '');
        if (!parentSlug) {
          throw new BadRequestError('Slug is required');
        }
        const parsed = AdminBroadcastSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Invalid request', parsed.error.errors);
        }
        const { message } = parsed.data;

        const room = await chatRoomForPage(parentSlug, eventSlug);
        if (!room) {
          throw new BadRequestError('Nobody has joined this page\'s chat yet, so there is no one to announce to.');
        }

        const pubsub = getChatPubSub();
        await pubsub.publishBroadcast(chatRoomKey(room), { message });
        logger.info({ slug: key, gameId: room.gameId }, 'Admin broadcast sent');
        return res.json({ success: true });
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to send admin broadcast');
        next(error);
      }
    })();
  }
);

// Legacy endpoints (kept for backwards compatibility, deprecated)
// GET /api/direct/:slug - Get current stream URL (legacy, keep for compatibility)
router.get(
  '/:slug',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        
        if (!slug) {
          throw new BadRequestError('Slug is required');
        }

        const key = slug.toLowerCase();
        const directStream = await prisma.directStream.findUnique({
          where: { slug: key },
          select: { id: true, slug: true, streamUrl: true, paywallEnabled: true },
        });

        if (directStream && directStream.streamUrl) {
          // 🔒 Same rule as /bootstrap: a paywalled stream's URL needs proof of payment.
          if (directStream.paywallEnabled) {
            const access = await checkStreamAccess(directStream, streamAccessCredentials(req));
            if (!access.granted) {
              return res.status(403).json({
                error: { code: 'PAYWALL_LOCKED', message: 'This stream requires a purchase' },
              });
            }
          }
          return res.json({ streamUrl: directStream.streamUrl });
        }

        throw new NotFoundError('No stream configured');
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to get stream URL');
        next(error);
      }
    })();
  }
);

// POST /api/direct/:slug - Update stream URL (legacy, use /settings instead)
router.post(
  '/:slug',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        const { streamUrl, password } = req.body;
        
        if (!slug) {
          throw new BadRequestError('Slug is required');
        }
        
        if (!streamUrl || typeof streamUrl !== 'string') {
          throw new BadRequestError('streamUrl is required');
        }

        const key = slug.toLowerCase();
        
        // Find existing stream to validate password
        const existingStream = await prisma.directStream.findUnique({
          where: { slug: key },
        });

        if (existingStream) {
          // Validate password for existing stream
          if (!password) {
            throw new UnauthorizedError('Password required');
          }
          const isValid = await bcrypt.compare(password, existingStream.adminPassword);
          if (!isValid) {
            logger.warn({ slug }, 'Invalid password attempt (legacy endpoint)');
            throw new UnauthorizedError('Invalid password');
          }
          
          // Update existing stream
          const updated = await prisma.directStream.update({
            where: { slug: key },
            data: { streamUrl },
          });
          
          logger.info({ slug, streamUrl }, 'Direct stream URL updated (legacy endpoint)');
          return res.json({ success: true, streamUrl: updated.streamUrl });
        }
        
        // An address nobody created stays unknown: creating it here would hand the caller
        // a page under somebody else's account, with a password the caller chose.
        throw new NotFoundError('Stream not found');
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to update stream URL (legacy)');
        next(error);
      }
    })();
  }
);

// POST /api/direct/:slug/checkout - Create DirectStream paywall checkout session
router.post(
  '/:slug/checkout',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;

        if (!slug) {
          throw new BadRequestError('Slug is required');
        }

        // Validate request body
        const validation = DirectStreamCheckoutSchema.safeParse(req.body);
        if (!validation.success) {
          throw new BadRequestError('Invalid request', validation.error.errors.map((e: any) => `${e.path.join('.')}: ${e.message}`).join(', '));
        }

        const { email, firstName, lastName, phone, returnUrl, seasonPass } = validation.data;

        // A parent who already paid for this stream (on another device, or after
        // losing the tab) gets their watch link by email instead of a second charge.
        // Only the inbox owner receives the link, so typing someone else's email
        // unlocks nothing.
        const { key: pageKey, parentSlug, eventSlug } = parseDirectKey(slug);
        const paidStream = await prisma.directStream.findUnique({
          where: { slug: parentSlug },
          select: { id: true, title: true },
        });
        // A ticket is for one game, so look for one for the game being bought.
        let gameId: string | null = null;
        let gameTitle: string | null = null;
        if (paidStream && eventSlug) {
          const game = await prisma.directStreamEvent.findUnique({
            where: { directStreamId_eventSlug: { directStreamId: paidStream.id, eventSlug } },
            select: { id: true, title: true },
          });
          if (!game) {
            throw new NotFoundError('Game not found');
          }
          gameId = game.id;
          gameTitle = game.title;
        }
        // A season pass is only "already paid" by a season pass; a game ticket counts toward it.
        const existingAccess = !paidStream
          ? null
          : seasonPass
            ? await findActiveSeasonPass(prisma, paidStream.id, email)
            : await findActiveDirectEntitlement(paidStream.id, email, gameId);
        if (paidStream && existingAccess) {
          if (claimWatchLinkSend(paidStream.id, email)) {
            await emailDirectWatchLink({
              // A pass opens the whole team page, so its link goes there.
              pageKey: seasonPass ? parentSlug : pageKey,
              streamTitle: seasonPass ? `the ${paidStream.title} season pass` : gameTitle || paidStream.title,
              email,
              tokenId: existingAccess.tokenId,
            });
          }
          logger.info({ slug }, 'DirectStream checkout skipped: this email already has access; watch link emailed');
          return res.json({ alreadyPaid: true });
        }

        // Get payment service
        const paymentService = getPaymentService();

        // Create checkout session
        const result = await paymentService.createDirectStreamCheckout(
          slug,
          email,
          firstName,
          lastName,
          phone,
          returnUrl,
          ...(seasonPass ? [{ seasonPass: true }] : []),
        );

        logger.info({
          slug,
          purchaseId: result.purchaseId
        }, 'DirectStream checkout session created');

        res.json(result);
      } catch (error: any) {
        logger.error({
          error,
          errorName: error.name,
          errorMessage: error.message,
          slug: req.params.slug,
        }, 'Failed to create checkout session');
        
        // AppError instances are already thrown and handled by middleware
        // Just pass them through to next()
        next(error);
      }
    })();
  }
);

// GET /api/direct/:slug/payment-methods - Get saved payment methods for email
router.get(
  '/:slug/payment-methods',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        
        const validation = GetPaymentMethodsQuerySchema.safeParse(req.query);
        if (!validation.success) {
          throw new BadRequestError('Email parameter is required');
        }

        const { email } = validation.data;

        // Check if stream exists
        const stream = await prisma.directStream.findUnique({
          where: { slug },
        });

        if (!stream) {
          throw new NotFoundError('Stream not found');
        }

        // Find viewer by email
        const viewer = await prisma.viewerIdentity.findUnique({
          where: { email },
        });

        if (!viewer) {
          return res.json({ hasSavedCard: false });
        }

        const recentPurchase = await prisma.purchase.findFirst({
          where: {
            viewerId: viewer.id,
            savePaymentMethod: true,
            cardLastFour: { not: null },
          },
          orderBy: { createdAt: 'desc' },
        });

        if (!recentPurchase) {
          return res.json({ hasSavedCard: false });
        }

        res.json({
          hasSavedCard: true,
          cardLastFour: recentPurchase.cardLastFour,
          cardBrand: recentPurchase.cardBrand,
        });
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to get payment methods');
        next(error);
      }
    })();
  }
);

// POST /api/direct/:slug/save-payment-method - Save payment method for viewer
router.post(
  '/:slug/save-payment-method',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;

        const validation = SavePaymentMethodSchema.safeParse(req.body);
        if (!validation.success) {
          throw new BadRequestError('Invalid request', validation.error.errors);
        }

        const { email, firstName, lastName } = validation.data;

        const stream = await prisma.directStream.findUnique({
          where: { slug },
        });

        if (!stream) {
          throw new NotFoundError('Stream not found');
        }

        let viewer = await prisma.viewerIdentity.findUnique({
          where: { email },
        });

        if (!viewer) {
          viewer = await prisma.viewerIdentity.create({
            data: {
              email,
              firstName: firstName || '',
              lastName: lastName || '',
            },
          });
        }

        return res.json({ success: true, viewerId: viewer.id });
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to save payment method');
        next(error);
      }
    })();
  }
);

// GET /api/direct/:slug/viewers/active - Get active viewers (last 2 minutes)
router.get(
  '/:slug/viewers/active',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        const key = slug.toLowerCase();
        const parts = key.split('/');
        const parentSlug = parts.length >= 2 ? parts[0] : key;

        const stream = await prisma.directStream.findUnique({
          where: { slug: parentSlug },
        });

        if (!stream) {
          throw new NotFoundError('Stream not found');
        }

        // Get viewers active within last 2 minutes, scoped to this stream
        const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);

        const registrations = await prisma.directStreamRegistration.findMany({
          where: {
            directStreamId: stream.id,
            viewerIdentity: {
              lastSeenAt: { gte: twoMinutesAgo },
            },
          },
          select: {
            viewerIdentity: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                lastSeenAt: true,
              },
            },
          },
          orderBy: {
            viewerIdentity: { lastSeenAt: 'desc' },
          },
        });

        const activeViewers = registrations.map((r) => r.viewerIdentity);

        // Mark viewers as active or inactive based on 1-minute threshold
        const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
        const viewersWithStatus = activeViewers.map((viewer: any) => ({
          ...viewer,
          isActive: viewer.lastSeenAt ? viewer.lastSeenAt >= oneMinuteAgo : false,
        }));

        res.json({
          viewers: viewersWithStatus,
          totalActive: viewersWithStatus.length,
        });
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to get active viewers');
        next(error);
      }
    })();
  }
);

// POST /api/direct/:slug/heartbeat - Update viewer activity timestamp
router.post(
  '/:slug/heartbeat',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { slug } = req.params;
        const { email, firstName, lastName } = req.body;

        if (!email) {
          throw new BadRequestError('Email is required');
        }

        const key = slug.toLowerCase();
        const parts = key.split('/');
        const parentSlug = parts.length >= 2 ? parts[0] : key;

        const stream = await prisma.directStream.findUnique({
          where: { slug: parentSlug },
        });

        if (!stream) {
          throw new NotFoundError('Stream not found');
        }

        // Upsert viewer with updated lastSeenAt
        await prisma.viewerIdentity.upsert({
          where: { email: email.toLowerCase().trim() },
          update: {
            lastSeenAt: new Date(),
          },
          create: {
            email: email.toLowerCase().trim(),
            firstName: firstName || '',
            lastName: lastName || '',
            lastSeenAt: new Date(),
          },
        });

        res.json({ success: true });
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Failed to update heartbeat');
        next(error);
      }
    })();
  }
);

// GET /api/direct/:slug/verify-access - Verify the caller has paid access to the stream.
// Proof is the entitlement token (x-fieldview-access header) or the stream admin's JWT.
router.get(
  '/:slug/verify-access',
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const { parentSlug, eventSlug } = parseDirectKey(req.params.slug);

        const stream = await prisma.directStream.findUnique({
          where: { slug: parentSlug },
          select: {
            id: true,
            slug: true,
            paywallEnabled: true,
            priceInCents: true,
            paywallMessage: true,
            streamUrl: true,
            game: {
              select: {
                streamSource: {
                  select: { muxPlaybackId: true, type: true, protectionLevel: true },
                },
              },
            },
          },
        });

        if (!stream) {
          throw new NotFoundError('Stream not found');
        }

        // An event can carry its own stream URL; otherwise it plays the parent's.
        let eventStreamUrl: string | null = null;
        let game: { id: string; paywallEnabled: boolean | null; priceInCents: number | null; paywallMessage: string | null } | null = null;
        if (eventSlug) {
          const event = await prisma.directStreamEvent.findUnique({
            where: { directStreamId_eventSlug: { directStreamId: stream.id, eventSlug } },
            select: { id: true, streamUrl: true, paywallEnabled: true, priceInCents: true, paywallMessage: true },
          });
          if (!event) {
            throw new NotFoundError('Stream event not found');
          }
          eventStreamUrl = event.streamUrl ?? null;
          game = event;
        }

        // Playable fields, only ever spread into hasAccess:true responses.
        const playableUrl = eventStreamUrl ?? stream.streamUrl;
        const vaStreamSource = stream.game?.streamSource ?? null;
        const vaMuxPlaybackId = eventStreamUrl
          ? extractMuxPlaybackId(eventStreamUrl)
          : (vaStreamSource?.muxPlaybackId ?? extractMuxPlaybackId(stream.streamUrl));
        const vaStreamProvider = eventStreamUrl
          ? inferStreamProvider(eventStreamUrl)
          : (vaStreamSource?.type ?? inferStreamProvider(stream.streamUrl));
        const vaProtectionLevel = vaStreamSource?.protectionLevel ?? (vaMuxPlaybackId ? 'moderate' : 'none');
        const grantedStreamFields = {
          streamUrl: playableUrl,
          muxPlaybackId: vaMuxPlaybackId,
          streamProvider: vaStreamProvider,
          protectionLevel: vaProtectionLevel,
        };

        if (!resolvePaywall({ stream, event: game }).active) {
          return res.json({ hasAccess: true, reason: 'no_paywall', ...grantedStreamFields });
        }

        const access = await checkStreamAccess(stream, streamAccessCredentials(req), game);
        logger.info({ slug: stream.slug, eventSlug, reason: access.reason }, 'Verified stream access');

        if (!access.granted) {
          return res.json({ hasAccess: false, reason: access.reason });
        }
        return res.json({ hasAccess: true, reason: access.reason, ...grantedStreamFields });
      } catch (error) {
        logger.error({ error, slug: req.params.slug }, 'Verify access failed');
        next(error);
      }
    })();
  }
);

const AccessLinkSchema = z.object({ email: z.string().email() });

// POST /api/direct/:slug/access-link - Email a buyer their watch link.
// Proves the caller owns the inbox. The response never says whether the
// email has paid, so it can't be used to probe who bought access.
router.post(
  '/:slug/access-link',
  accessLinkRateLimit,
  (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      try {
        const parsed = AccessLinkSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('A valid email is required');
        }
        const email = parsed.data.email.toLowerCase().trim();
        const { key, parentSlug, eventSlug } = parseDirectKey(req.params.slug);

        const stream = await prisma.directStream.findUnique({
          where: { slug: parentSlug },
          select: { id: true, title: true },
        });
        const game =
          stream && eventSlug
            ? await prisma.directStreamEvent.findUnique({
                where: { directStreamId_eventSlug: { directStreamId: stream.id, eventSlug } },
                select: { id: true, title: true },
              })
            : null;
        const entitlement = stream ? await findActiveDirectEntitlement(stream.id, email, game?.id ?? null) : null;

        if (stream && entitlement) {
          await emailDirectWatchLink({
            pageKey: key,
            streamTitle: game?.title || stream.title,
            email,
            tokenId: entitlement.tokenId,
          });
        }

        return res.status(202).json({ sent: true });
      } catch (error) {
        next(error);
      }
    })();
  }
);

// GET /api/direct/:slug/viewer-count - People in this page's chat right now (public, no auth).
// A game page counts its own viewers, not the whole team's.
router.get(
  '/:slug/viewer-count',
  (req: Request, res: Response) => {
    const { slug } = req.params;
    if (!slug) {
      throw new BadRequestError('Slug is required');
    }

    void (async () => {
      try {
        const { parentSlug, eventSlug } = parseDirectKey(slug);
        const room = await chatRoomForPage(parentSlug, eventSlug);
        if (!room) {
          return res.json({ count: 0 });
        }
        return res.json({ count: getChatPubSub().getSubscriberCount(chatRoomKey(room)) });
      } catch (error) {
        logger.error({ error, slug }, 'Failed to get viewer count');
        return res.json({ count: 0 });
      }
    })();
  }
);

export function createDirectRouter(): Router {
  return router;
}



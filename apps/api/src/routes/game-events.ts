/**
 * Crowdsourced game-event routes
 *
 * POST   /api/direct/:slug/events
 * POST   /api/direct/:slug/events/:id/confirm
 * POST   /api/direct/:slug/events/:id/resolve
 * GET    /api/direct/:slug/events
 * POST   /api/public/direct/:slug/score-alerts  (mounted separately below via same router? No — this file is under /api/direct)
 */

import {
  ReportGameEventBodySchema,
  ResolveGameEventSchema,
} from '@fieldview/data-model';
import { Router, type Request, type Response, type NextFunction } from 'express';

import { comparePassword } from '../lib/encryption';
import { BadRequestError, ForbiddenError, NotFoundError, UnauthorizedError } from '../lib/errors';
import { getGameEventPubSub } from '../lib/game-event-pubsub';
import { logger } from '../lib/logger';
import { parsePhoneToE164 } from '../lib/phone';
import { prisma } from '../lib/prisma';
import { authorizeParticipant, isStreamAdminToken, bearerToken, STREAM_GATE_SELECT } from '../lib/stream-participant';
import { getSmsComplianceFromRequest, requestClientMeta } from '../lib/sms/consentFromRequest';
import { gameEventRateLimit } from '../middleware/rateLimit';
import {
  requireViewerAuth,
  requireViewerId,
  type ViewerAuthRequest,
} from '../middleware/viewer-auth';
import { ChatRepository } from '../repositories/implementations/ChatRepository';
import {
  ChatEventWriterAdapter,
  PrismaScoreboardMutator,
  ScoreAlertFanoutAdapter,
  ScoreboardBroadcasterAdapter,
} from '../repositories/implementations/GameEventAdapters';
import { GameEventRepository } from '../repositories/implementations/GameEventRepository';
import { GameRepository } from '../repositories/implementations/GameRepository';
import { ViewerIdentityRepository } from '../repositories/implementations/ViewerIdentityRepository';
import { GameEventService } from '../services/GameEventService';
import { SmsService } from '../services/SmsService';

const router: Router = Router();

function parentSlug(slug: string): string {
  const key = slug.toLowerCase();
  const parts = key.split('/');
  return parts.length >= 2 ? parts[0] : key;
}

let service: GameEventService | null = null;

function getService(): GameEventService {
  if (!service) {
    const repo = new GameEventRepository(prisma);
    const chatRepo = new ChatRepository(prisma);
    const gameRepo = new GameRepository(prisma);
    const viewerRepo = new ViewerIdentityRepository(prisma);
    const sms = new SmsService(gameRepo, viewerRepo, viewerRepo);
    service = new GameEventService(
      repo,
      repo,
      repo,
      repo,
      new PrismaScoreboardMutator(prisma),
      new ChatEventWriterAdapter(chatRepo),
      getGameEventPubSub(),
      new ScoreboardBroadcasterAdapter(),
      new ScoreAlertFanoutAdapter(prisma, sms)
    );
  }
  return service;
}

function requireSlugMatch(req: ViewerAuthRequest, _res: Response, next: NextFunction): void {
  const routeSlug = parentSlug(req.params.slug);
  if (req.slug && parentSlug(req.slug) !== routeSlug) {
    return next(new ForbiddenError('Token not valid for this stream'));
  }
  next();
}

/** Reporting and confirming need the coach's crowd-reporting switch and, on a paid game, a ticket. */
async function requireReportAccess(req: ViewerAuthRequest, slug: string): Promise<void> {
  const stream = await prisma.directStream.findUnique({ where: { slug }, select: STREAM_GATE_SELECT });
  if (!stream) throw new NotFoundError('Stream not found');
  await authorizeParticipant(req, { parentSlug: slug, stream, event: null }, 'report');
}

/** Resolving a report is for the coach (admin JWT) or the scorekeeper (producer password). */
async function requireProducer(req: Request, slug: string): Promise<string> {
  if (isStreamAdminToken(bearerToken(req), slug)) {
    return 'Admin';
  }

  const stream = await prisma.directStream.findUnique({
    where: { slug },
    include: { scoreboards: { where: { directStreamEventId: null }, take: 1 } },
  });
  if (!stream) throw new NotFoundError('Stream not found');
  const board = stream.scoreboards[0];
  if (!board?.producerPassword) {
    throw new UnauthorizedError('Only the coach can do that.');
  }
  const password = (req.body as { producerPassword?: string }).producerPassword;
  if (!password) throw new UnauthorizedError('Producer password required');
  const ok = await comparePassword(password, board.producerPassword);
  if (!ok) throw new UnauthorizedError('Invalid password');
  return 'Producer';
}

/**
 * GET /api/direct/:slug/events
 */
router.get('/:slug/events', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const slug = parentSlug(req.params.slug);
    const status = req.query.status as 'pending' | 'confirmed' | 'rejected' | undefined;
    const events = await getService().list(slug, status);
    res.json({ events });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/direct/:slug/events
 */
router.post(
  '/:slug/events',
  requireViewerAuth,
  requireSlugMatch,
  gameEventRateLimit,
  async (req: ViewerAuthRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = ReportGameEventBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid event');
      }
      await requireReportAccess(req, parentSlug(req.params.slug));
      const result = await getService().report({
        slug: parentSlug(req.params.slug),
        viewerId: requireViewerId(req),
        displayName: req.displayName ?? 'Viewer',
        eventTypeId: parsed.data.eventTypeId,
        team: parsed.data.team,
        clockSeconds: parsed.data.clockSeconds,
        jerseyNumber: parsed.data.jerseyNumber,
        detail: parsed.data.detail,
        detailValue: parsed.data.detailValue,
        note: parsed.data.note,
        filmTimeSeconds: parsed.data.filmTimeSeconds,
      });
      logger.info(
        { slug: req.params.slug, eventId: result.event.id, viewerId: req.viewerId },
        'Game event reported'
      );
      res.status(201).json(result.payload);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/direct/:slug/events/:id/confirm
 */
router.post(
  '/:slug/events/:id/confirm',
  requireViewerAuth,
  requireSlugMatch,
  async (req: ViewerAuthRequest, res: Response, next: NextFunction) => {
    try {
      await requireReportAccess(req, parentSlug(req.params.slug));
      const result = await getService().confirm({
        slug: parentSlug(req.params.slug),
        eventId: req.params.id,
        viewerId: requireViewerId(req),
      });
      res.json(result.payload);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/direct/:slug/events/:id/resolve
 */
router.post(
  '/:slug/events/:id/resolve',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const slug = parentSlug(req.params.slug);
      const parsed = ResolveGameEventSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new BadRequestError('action must be confirm or reject');
      }
      const resolverName = await requireProducer(req, slug);
      const result = await getService().resolve({
        slug,
        eventId: req.params.id,
        action: parsed.data.action,
        resolverName,
      });
      res.json(result.payload);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/direct/:slug/score-alerts
 * Opt in to SMS score alerts for this stream.
 */
router.post('/:slug/score-alerts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const slug = parentSlug(req.params.slug);
    const body = req.body as { phoneE164?: string; smsOptIn?: boolean };
    const phoneRaw = String(body.phoneE164 ?? '').trim();
    if (!phoneRaw) {
      throw new BadRequestError('Phone number is required');
    }
    const phoneE164 = parsePhoneToE164(phoneRaw);
    if (body.smsOptIn !== true) {
      throw new BadRequestError('SMS opt-in is required to receive score alerts');
    }

    const stream = await prisma.directStream.findUnique({ where: { slug } });
    if (!stream) throw new NotFoundError('Stream not found');

    let viewer = await prisma.viewerIdentity.findFirst({ where: { phoneE164 } });
    if (!viewer) {
      viewer = await prisma.viewerIdentity.create({
        data: {
          email: `sms-${phoneE164.replace(/\D/g, '')}@alerts.fieldview.live`,
          phoneE164,
        },
      });
    }

    const existing = await prisma.subscription.findFirst({
      where: { viewerId: viewer.id, directStreamId: stream.id, status: 'active' },
    });
    if (!existing) {
      await prisma.subscription.create({
        data: {
          viewerId: viewer.id,
          directStreamId: stream.id,
          preference: 'sms',
          confirmed: true,
          confirmedAt: new Date(),
          status: 'active',
        },
      });
    }

    const compliance = getSmsComplianceFromRequest();
    const meta = requestClientMeta(req);
    await compliance.recordViewerConsent({
      phoneE164,
      source: `score-alerts:${slug}`,
      ...meta,
    });

    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;

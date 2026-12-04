/**
 * Social Producer Panel - Scoreboard APIs
 * Manages game scoreboard with configurable access control
 */

import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { comparePassword, hashPassword } from '../lib/encryption';
import { adminJwtAuth } from '../middleware/admin-jwt';
import {
  PeriodLabeler,
  sportRegistry,
  seedClockSeconds,
  resolveClockSeconds,
  formatClock,
  UpdateGameScoreboardSchema,
  ValidateProducerPasswordSchema,
  SetClockSchema,
} from '@fieldview/data-model';
import { getScoreboardPubSub, type ScoreboardEvent } from '../lib/scoreboard-pubsub';
import { NotFoundError, BadRequestError, UnauthorizedError, ForbiddenError, ConflictError } from '../lib/errors';
import { getOrCreateScopedScoreboard, type ScopedScoreboard } from '../lib/scoreboard-scope';
import { getScoreboardChangePubSub } from '../lib/scoreboard-change-pubsub';
import {
  authorizeParticipant,
  bearerToken,
  COACH_NAME,
  isStreamAdminToken,
  type CrowdAction,
  type Participant,
} from '../lib/stream-participant';
import { scoreboardChanges } from '../services/scoreboard-change.service';
import type { AppendScoreboardChange } from '../services/scoreboard-change.interfaces';

const router: Router = Router();
const periodLabeler = new PeriodLabeler(sportRegistry);

function clockDirectionFor(sport: string): 'up' | 'down' | 'none' {
  try {
    return sportRegistry.getSport(sport).clock.mode;
  } catch {
    return 'up';
  }
}

function displayedClock(sport: string, sb: {
  clockMode: string;
  clockSeconds: number;
  clockStartedAt: Date | string | null;
}): string {
  return formatClock(resolveClockSeconds({
    mode: (sb.clockMode as 'stopped' | 'running' | 'paused') ?? 'stopped',
    clockDirection: clockDirectionFor(sport),
    clockSeconds: sb.clockSeconds,
    clockStartedAt: sb.clockStartedAt,
  }));
}

/** Records one change in the board's history and sends it live to everyone watching. */
async function noteChange(scopeKey: string, change: AppendScoreboardChange): Promise<void> {
  try {
    const record = await scoreboardChanges.append(change);
    if (record) getScoreboardChangePubSub().publish(scopeKey, record);
  } catch (error) {
    logger.error({ error }, 'Failed to record scoreboard change');
  }
}

/** History context for a change made now: who, and where the game stood. */
function changeBase(scoped: ScopedScoreboard, editor: Participant) {
  const sb = scoped.scoreboard;
  return {
    scoreboardId: sb.id,
    matchClockLabel: displayedClock(scoped.stream.sport, sb),
    periodLabel: periodLabeler.formatPeriod(scoped.stream.sport, sb.period ?? 1, sb.periodDetail),
    editedBy: editor.displayName,
    viewerIdentityId: editor.viewerId,
  };
}

type EditorAction = CrowdAction | 'coach_only';

/**
 * Who is making this change. The coach (stream admin JWT) or the scorekeeper
 * (the board's producer password, when one is set) may do anything. Otherwise
 * the caller must pass the crowd gate for the action: coach's switch on, signed
 * in for this game, and paid when the game is paywalled. Clock reset and full
 * board edits are coach-only.
 */
async function resolveEditor(req: Request, scoped: ScopedScoreboard, action: EditorAction): Promise<Participant> {
  if (isStreamAdminToken(bearerToken(req), scoped.parentSlug)) {
    return { kind: 'coach', displayName: COACH_NAME, viewerId: null };
  }

  const body = (req.body ?? {}) as { producerPassword?: unknown; viewerToken?: unknown };
  const hash = scoped.scoreboard.producerPassword;
  if (hash && typeof body.producerPassword === 'string' && body.producerPassword) {
    if (await comparePassword(body.producerPassword, hash)) {
      return { kind: 'coach', displayName: 'Scorekeeper', viewerId: null };
    }
    throw new UnauthorizedError('Invalid password');
  }

  if (action === 'coach_only') {
    throw new UnauthorizedError('Only the coach can do that.');
  }

  const participant = await authorizeParticipant(
    req,
    { parentSlug: scoped.parentSlug, stream: scoped.stream, event: scoped.event },
    action,
    { viewerToken: typeof body.viewerToken === 'string' ? body.viewerToken : null },
  );
  return participant;
}

interface EditorLocals {
  scoped: ScopedScoreboard;
  editor: Participant;
}

function editorFor(action: EditorAction) {
  return (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      const scoped = await getOrCreateScopedScoreboard(req.params.slug);
      const editor = await resolveEditor(req, scoped, action);
      Object.assign(res.locals, { scoped, editor } satisfies EditorLocals);
      next();
    })().catch((error: unknown) => {
      logger.warn({ error, slug: req.params.slug, action }, 'Scoreboard change refused');
      next(error);
    });
  };
}

const locals = (res: Response) => res.locals as unknown as EditorLocals;

function defaultScoreboardTeamNames(stream: {
  scoreboardHomeTeam: string | null;
  scoreboardAwayTeam: string | null;
  scoreboardHomeColor: string | null;
  scoreboardAwayColor: string | null;
}) {
  return {
    homeTeamName: stream.scoreboardHomeTeam ?? 'Home',
    awayTeamName: stream.scoreboardAwayTeam ?? 'Away',
    homeJerseyColor: stream.scoreboardHomeColor ?? '#003366',
    awayJerseyColor: stream.scoreboardAwayColor ?? '#CC0000',
  };
}

/**
 * GET /api/direct/:slug/scoreboard
 * Public - Get current scoreboard state
 */
router.get('/:slug/scoreboard', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const scoped = await getOrCreateScopedScoreboard(req.params.slug);
    const slug = scoped.scopeKey;
    const stream = scoped.stream;
    const { scoreboard } = stream;

    // Public response (don't expose password hash)
    const response = toScoreboardEvent(scoreboard!, stream!.sport);

    res.json({
      ...response,
      id: scoreboard!.id,
      requiresPassword: !!scoreboard!.producerPassword,
    });
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to fetch scoreboard');
    next(error);
  }
});

/** Build a ScoreboardEvent from a Prisma scoreboard record */
function toScoreboardEvent(sb: {
  homeTeamName: string;
  awayTeamName: string;
  homeJerseyColor: string;
  awayJerseyColor: string;
  homeHighlightColor?: string | null;
  awayHighlightColor?: string | null;
  homeScore: number;
  awayScore: number;
  clockMode: string;
  clockSeconds: number;
  clockStartedAt: Date | string | null;
  isVisible: boolean;
  position: string;
  lastEditedBy: string | null;
  lastEditedAt: Date | string | null;
  period?: number;
  periodDetail?: string | null;
}, sport = 'generic'): ScoreboardEvent {
  const period = sb.period ?? 1;
  const periodDetail = sb.periodDetail ?? null;
  let hideClock = false;
  let clockDirection: 'up' | 'down' | 'none' = 'up';
  try {
    const sportConfig = sportRegistry.getSport(sport);
    hideClock = sportConfig.clock.mode === 'none';
    clockDirection = sportConfig.clock.mode;
  } catch {
    hideClock = false;
    clockDirection = 'up';
  }
  return {
    homeTeamName: sb.homeTeamName,
    awayTeamName: sb.awayTeamName,
    homeJerseyColor: sb.homeJerseyColor,
    awayJerseyColor: sb.awayJerseyColor,
    homeHighlightColor: sb.homeHighlightColor ?? null,
    awayHighlightColor: sb.awayHighlightColor ?? null,
    homeScore: sb.homeScore,
    awayScore: sb.awayScore,
    clockMode: sb.clockMode,
    clockSeconds: sb.clockSeconds,
    clockStartedAt: typeof sb.clockStartedAt === 'string'
      ? sb.clockStartedAt
      : sb.clockStartedAt?.toISOString?.() ?? null,
    isVisible: sb.isVisible,
    position: sb.position,
    lastEditedBy: sb.lastEditedBy,
    lastEditedAt: typeof sb.lastEditedAt === 'string'
      ? sb.lastEditedAt
      : sb.lastEditedAt?.toISOString?.() ?? null,
    period,
    periodDetail,
    periodLabel: periodLabeler.formatPeriod(sport, period, periodDetail),
    sport,
    hideClock,
    clockDirection,
  };
}

/**
 * GET /api/direct/:slug/scoreboard/stream
 * SSE endpoint for real-time scoreboard updates.
 */
router.get('/:slug/scoreboard/stream', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  let unsubscribe = (): void => undefined;
  const pingInterval = setInterval(() => {
    res.write(`: ping\n\n`);
  }, 30000);

  req.on('close', () => {
    clearInterval(pingInterval);
    unsubscribe();
  });

  void (async () => {
    try {
      const scoped = await getOrCreateScopedScoreboard(req.params.slug);
      const slug = scoped.scopeKey;
      const stream = scoped.stream;
      if (stream.scoreboard) {
        const snapshot = toScoreboardEvent(stream.scoreboard, stream.sport);
        res.write(`event: scoreboard_snapshot\n`);
        res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
      }
      const unsubscribeBoard = getScoreboardPubSub().subscribe(slug, (data) => {
        res.write(`event: scoreboard_update\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      });
      const unsubscribeChanges = getScoreboardChangePubSub().subscribe(slug, (change) => {
        res.write(`event: scoreboard_change\n`);
        res.write(`data: ${JSON.stringify(change)}\n\n`);
      });
      unsubscribe = () => {
        unsubscribeBoard();
        unsubscribeChanges();
      };
    } catch (error) {
      logger.error({ error, slug: req.params.slug }, 'Failed to open scoreboard stream');
    }
  })();
});

/**
 * POST /api/direct/:slug/scoreboard/validate
 * Validate producer password
 */
router.post('/:slug/scoreboard/validate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const scoped = await getOrCreateScopedScoreboard(req.params.slug);
    const slug = scoped.scopeKey;
    const stream = scoped.stream;
    const validation = ValidateProducerPasswordSchema.safeParse(req.body);
    if (!validation.success) {
      throw new BadRequestError('Producer password is required');
    }

    const { producerPassword } = validation.data;
    const { scoreboard } = stream;

    if (!scoreboard.producerPassword) {
      // No password set = open editing
      return res.json({ valid: true });
    }

    const isValid = await comparePassword(producerPassword, scoreboard.producerPassword);
    res.json({ valid: isValid });
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to validate producer password');
    next(error);
  }
});

/** The board as the producer panel and viewer-update return it. */
function boardResponse(sb: {
  id: string;
  homeTeamName: string;
  awayTeamName: string;
  homeJerseyColor: string;
  awayJerseyColor: string;
  homeScore: number;
  awayScore: number;
  clockMode: string;
  clockSeconds: number;
  clockStartedAt: Date | null;
  isVisible: boolean;
  position: string;
  lastEditedBy: string | null;
  lastEditedAt: Date | null;
}) {
  return {
    id: sb.id,
    homeTeamName: sb.homeTeamName,
    awayTeamName: sb.awayTeamName,
    homeJerseyColor: sb.homeJerseyColor,
    awayJerseyColor: sb.awayJerseyColor,
    homeScore: sb.homeScore,
    awayScore: sb.awayScore,
    clockMode: sb.clockMode,
    clockSeconds: sb.clockSeconds,
    clockStartedAt: sb.clockStartedAt?.toISOString() ?? null,
    isVisible: sb.isVisible,
    position: sb.position,
    lastEditedBy: sb.lastEditedBy,
    lastEditedAt: sb.lastEditedAt?.toISOString() ?? null,
  };
}

const LOGGED_FIELDS = ['homeScore', 'awayScore', 'homeTeamName', 'awayTeamName', 'period'] as const;
type LoggedField = (typeof LOGGED_FIELDS)[number];

/** History rows for the score, name and half fields a write changed. */
async function noteFieldChanges(
  scoped: ScopedScoreboard,
  editor: Participant,
  next: Partial<Record<LoggedField, string | number | null | undefined>>,
): Promise<void> {
  const before = scoped.scoreboard;
  const sport = scoped.stream.sport;
  for (const field of LOGGED_FIELDS) {
    const value = next[field];
    if (value === undefined || value === null) continue;
    const fromValue = field === 'period'
      ? periodLabeler.formatPeriod(sport, before.period ?? 1, before.periodDetail)
      : String(before[field]);
    const toValue = field === 'period'
      ? periodLabeler.formatPeriod(sport, Number(value), before.periodDetail)
      : String(value);
    await noteChange(scoped.scopeKey, {
      ...changeBase(scoped, editor),
      ...(field === 'period' ? { periodLabel: toValue } : {}),
      field,
      fromValue,
      toValue,
    });
  }
}

/**
 * POST /api/direct/:slug/scoreboard
 * Full board edit (names, colours, visibility, score, half). Coach or scorekeeper only.
 */
router.post('/:slug/scoreboard', editorFor('coach_only'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { scoped, editor } = locals(res);
    const validation = UpdateGameScoreboardSchema.safeParse(req.body);
    if (!validation.success) {
      const firstError = validation.error.errors[0];
      const errorMessage = firstError ? `${firstError.path.join('.')}: ${firstError.message}` : 'Invalid request';
      throw new BadRequestError(errorMessage, validation.error.errors);
    }

    // producerPassword only proves access; lastEditedBy comes from who signed in.
    const { producerPassword: _password, lastEditedBy: _claimedEditor, ...updateData } = validation.data;

    const updatedScoreboard = await prisma.gameScoreboard.update({
      where: { id: scoped.scoreboard.id },
      data: {
        ...updateData,
        lastEditedBy: editor.displayName,
        lastEditedAt: new Date(),
      },
    });

    await noteFieldChanges(scoped, editor, updateData);
    getScoreboardPubSub().publish(scoped.scopeKey, toScoreboardEvent(updatedScoreboard, scoped.stream.sport));

    res.json(boardResponse(updatedScoreboard));
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to update scoreboard');
    next(error);
  }
});

/**
 * POST /api/direct/:slug/scoreboard/clock/start
 * Start or resume the clock. Coach, scorekeeper, or the paid crowd when the coach allows it.
 */
router.post('/:slug/scoreboard/clock/start', editorFor('clock'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { scoped, editor } = locals(res);
    const { scoreboard, stream } = scoped;
    const now = new Date();

    // If paused, resume from current clockSeconds; if stopped, seed from sport catalog
    let currentSeconds: number;
    if (scoreboard.clockMode === 'paused') {
      currentSeconds = scoreboard.clockSeconds;
    } else {
      try {
        currentSeconds = seedClockSeconds(sportRegistry.getSport(stream.sport));
      } catch {
        currentSeconds = 0;
      }
    }

    const updatedScoreboard = await prisma.gameScoreboard.update({
      where: { id: scoreboard.id },
      data: {
        clockMode: 'running',
        clockStartedAt: now,
        clockSeconds: currentSeconds,
        lastEditedBy: editor.displayName,
        lastEditedAt: now,
      },
    });

    await noteChange(scoped.scopeKey, {
      ...changeBase(scoped, editor),
      field: 'clock_start',
      fromValue: displayedClock(stream.sport, scoreboard),
      toValue: formatClock(currentSeconds),
    });
    getScoreboardPubSub().publish(scoped.scopeKey, toScoreboardEvent(updatedScoreboard, stream.sport));

    res.json({
      clockMode: updatedScoreboard.clockMode,
      clockStartedAt: updatedScoreboard.clockStartedAt?.toISOString(),
      clockSeconds: updatedScoreboard.clockSeconds,
    });
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to start clock');
    next(error);
  }
});

/**
 * POST /api/direct/:slug/scoreboard/clock/pause
 * Pause the clock. Coach, scorekeeper, or the paid crowd when the coach allows it.
 */
router.post('/:slug/scoreboard/clock/pause', editorFor('clock'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { scoped, editor } = locals(res);
    const { scoreboard, stream } = scoped;

    // Resolve current clock value respecting sport direction (up/down/none)
    let finalSeconds = scoreboard.clockSeconds;
    if (scoreboard.clockMode === 'running' && scoreboard.clockStartedAt) {
      finalSeconds = resolveClockSeconds({
        mode: 'running',
        clockDirection: clockDirectionFor(stream.sport),
        clockSeconds: scoreboard.clockSeconds,
        clockStartedAt: scoreboard.clockStartedAt,
      });
    }

    const now = new Date();
    const updatedScoreboard = await prisma.gameScoreboard.update({
      where: { id: scoreboard.id },
      data: {
        clockMode: 'paused',
        clockSeconds: finalSeconds,
        clockStartedAt: null,
        lastEditedBy: editor.displayName,
        lastEditedAt: now,
      },
    });

    await noteChange(scoped.scopeKey, {
      ...changeBase(scoped, editor),
      field: 'clock_pause',
      fromValue: displayedClock(stream.sport, scoreboard),
      toValue: formatClock(finalSeconds),
    });
    getScoreboardPubSub().publish(scoped.scopeKey, toScoreboardEvent(updatedScoreboard, stream.sport));

    res.json({
      clockMode: updatedScoreboard.clockMode,
      clockSeconds: updatedScoreboard.clockSeconds,
      clockStartedAt: null,
    });
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to pause clock');
    next(error);
  }
});

/**
 * POST /api/direct/:slug/scoreboard/clock/reset
 * Reset the clock. Coach or scorekeeper only.
 */
router.post('/:slug/scoreboard/clock/reset', editorFor('coach_only'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { scoped, editor } = locals(res);
    const { scoreboard, stream } = scoped;

    let seedSeconds = 0;
    try {
      seedSeconds = seedClockSeconds(sportRegistry.getSport(stream.sport));
    } catch { /* default 0 */ }

    const now = new Date();
    const updatedScoreboard = await prisma.gameScoreboard.update({
      where: { id: scoreboard.id },
      data: {
        clockMode: 'stopped',
        clockSeconds: seedSeconds,
        clockStartedAt: null,
        lastEditedBy: editor.displayName,
        lastEditedAt: now,
      },
    });

    await noteChange(scoped.scopeKey, {
      ...changeBase(scoped, editor),
      field: 'clock_reset',
      fromValue: displayedClock(stream.sport, scoreboard),
      toValue: formatClock(seedSeconds),
    });
    getScoreboardPubSub().publish(scoped.scopeKey, toScoreboardEvent(updatedScoreboard, stream.sport));

    res.json({
      clockMode: updatedScoreboard.clockMode,
      clockSeconds: updatedScoreboard.clockSeconds,
      clockStartedAt: null,
    });
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to reset clock');
    next(error);
  }
});

/**
 * GET /api/direct/:slug/scoreboard/changes
 * Newest score and clock commits for this board.
 */
router.get('/:slug/scoreboard/changes', async (req: Request, res: Response, next: NextFunction) => {
  let slug = req.params.slug;
  try {
    const scoped = await getOrCreateScopedScoreboard(req.params.slug);
    slug = scoped.scopeKey;
    const stream = scoped.stream;
    if (!stream.scoreboard) {
      throw new NotFoundError('Scoreboard not found');
    }
    const changes = await scoreboardChanges.listRecent(stream.scoreboard.id);
    res.json(changes);
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to list scoreboard changes');
    next(error);
  }
});

/**
 * POST /api/direct/:slug/scoreboard/clock/set
 * Set the match clock to a linesman time and run from that instant.
 */
router.post('/:slug/scoreboard/clock/set', editorFor('clock'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { scoped, editor } = locals(res);
    const { stream, scoreboard } = scoped;
    const validation = SetClockSchema.safeParse(req.body);
    if (!validation.success) {
      const firstError = validation.error.errors[0];
      const errorMessage = firstError ? `${firstError.path.join('.')}: ${firstError.message}` : 'Invalid request';
      throw new BadRequestError(errorMessage, validation.error.errors);
    }

    const now = new Date();
    const updatedScoreboard = await prisma.gameScoreboard.update({
      where: { id: scoreboard.id },
      data: {
        clockMode: 'running',
        clockSeconds: validation.data.clockSeconds,
        clockStartedAt: now,
        lastEditedBy: editor.displayName,
        lastEditedAt: now,
      },
    });

    await noteChange(scoped.scopeKey, {
      ...changeBase(scoped, editor),
      field: 'clock',
      fromValue: displayedClock(stream.sport, scoreboard),
      toValue: formatClock(validation.data.clockSeconds),
      matchClockLabel: formatClock(validation.data.clockSeconds),
    });

    const event = toScoreboardEvent(updatedScoreboard, stream.sport);
    getScoreboardPubSub().publish(scoped.scopeKey, event);

    res.json({
      ...event,
      id: updatedScoreboard.id,
      requiresPassword: !!updatedScoreboard.producerPassword,
    });
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to set clock');
    next(error);
  }
});

/**
 * POST /api/direct/:slug/scoreboard/setup
 * Admin-only: Create scoreboard with optional producer password
 */
router.post('/:slug/scoreboard/setup', adminJwtAuth, async (req: Request, res: Response, next: NextFunction) => {
  const slug = req.params.slug.split('/')[0]?.toLowerCase() || req.params.slug;

  try {
    const stream = await prisma.directStream.findUnique({
      where: { slug },
    });

    if (!stream) {
      throw new NotFoundError('Stream not found');
    }

    const existing = await prisma.gameScoreboard.findFirst({
      where: { directStreamId: stream.id, directStreamEventId: null },
    });
    if (existing) {
      throw new ConflictError('Scoreboard already exists');
    }

    const { producerPassword, ...scoreboardData } = req.body;

    const hashedPassword = producerPassword
      ? await hashPassword(producerPassword)
      : null;

    const scoreboard = await prisma.gameScoreboard.create({
      data: {
        directStreamId: stream.id,
        ...scoreboardData,
        producerPassword: hashedPassword,
      },
    });

    res.status(201).json({
      id: scoreboard.id,
      homeTeamName: scoreboard.homeTeamName,
      awayTeamName: scoreboard.awayTeamName,
      homeJerseyColor: scoreboard.homeJerseyColor,
      awayJerseyColor: scoreboard.awayJerseyColor,
      requiresPassword: !!scoreboard.producerPassword,
    });
  } catch (error) {
    logger.error({ error, slug: req.params.slug }, 'Failed to create scoreboard');
    next(error);
  }
});

/**
 * POST /api/direct/:slug/scoreboard/viewer-update  { field, value, viewerToken? }
 * One field at a time from the watch page: score, team name or half.
 * Access: the coach, or a signed-in viewer who passes the crowd gate
 * (coach's switch on, and paid when the game is paywalled). A guest may
 * change the score only when the coach allows anonymous score edits.
 */
const VIEWER_FIELDS: Record<string, CrowdAction> = {
  homeScore: 'score',
  awayScore: 'score',
  homeTeamName: 'teamName',
  awayTeamName: 'teamName',
  period: 'period',
};

function sanitizeViewerValue(field: string, value: unknown): number | string {
  if (field === 'homeScore' || field === 'awayScore') {
    const score = parseInt(String(value), 10);
    if (isNaN(score) || score < 0 || score > 999) {
      throw new BadRequestError('Score must be between 0 and 999');
    }
    return score;
  }
  if (field === 'period') {
    const period = Number(value);
    if (!Number.isInteger(period) || period < 1 || period > 99) {
      throw new BadRequestError('Half must be a whole number from 1 to 99');
    }
    return period;
  }
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length === 0 || name.length > 30) {
    throw new BadRequestError('Team name must be 1-30 characters');
  }
  return name;
}

router.post('/:slug/scoreboard/viewer-update', async (req: Request, res: Response, next: NextFunction) => {
  const { field, value } = (req.body ?? {}) as { field?: string; value?: unknown };

  try {
    if (!field || value === undefined) {
      throw new BadRequestError('Field and value required');
    }
    const action = VIEWER_FIELDS[field];
    if (!action) {
      throw new BadRequestError('Invalid field');
    }

    const scoped = await getOrCreateScopedScoreboard(req.params.slug);
    const editor = await resolveEditor(req, scoped, action);
    const sanitizedValue = sanitizeViewerValue(field, value);

    const updatedScoreboard = await prisma.gameScoreboard.update({
      where: { id: scoped.scoreboard.id },
      data: {
        [field]: sanitizedValue,
        lastEditedBy: editor.displayName,
        lastEditedAt: new Date(),
      },
    });

    await noteFieldChanges(scoped, editor, { [field]: sanitizedValue });
    const event = toScoreboardEvent(updatedScoreboard, scoped.stream.sport);
    getScoreboardPubSub().publish(scoped.scopeKey, event);

    logger.info({ slug: scoped.scopeKey, field, editor: editor.kind }, 'Viewer updated scoreboard');

    res.json({ ...boardResponse(updatedScoreboard), period: event.period, periodLabel: event.periodLabel });
  } catch (error) {
    logger.warn({ error, slug: req.params.slug, field }, 'Viewer scoreboard update refused or failed');
    next(error);
  }
});

export default router;

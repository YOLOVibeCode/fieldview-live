/**
 * Public Game Chat Routes
 * 
 * SSE streaming + message sending for any game type.
 */

import express, { type Router, type Response } from 'express';
import { z } from 'zod';

import { prisma } from '../lib/prisma';
import { validateRequest } from '../middleware/validation';
import {
  requireViewerAuth,
  requireGameMatch,
  requireViewerId,
  requireGameId,
  type ViewerAuthRequest,
} from '../middleware/viewer-auth';
import { ChatRepository } from '../repositories/implementations/ChatRepository';
import { ChatService } from '../services/ChatService';
import { getChatPubSub } from '../lib/chat-pubsub';
import { logger } from '../lib/logger';
import { verifyViewerToken } from '../lib/viewer-jwt';
import { UnauthorizedError } from '../lib/errors';
import { parseDirectKey } from '../lib/direct-slug';
import { authorizeParticipant, STREAM_GATE_SELECT, type ParticipantContext } from '../lib/stream-participant';

const router = express.Router();

// Lazy initialization
let chatServiceInstance: ChatService | null = null;

function getChatService(): ChatService {
  if (!chatServiceInstance) {
    const chatRepo = new ChatRepository(prisma);
    const pubsub = getChatPubSub();
    chatServiceInstance = new ChatService(chatRepo, pubsub);
  }
  return chatServiceInstance;
}

const STREAM_GATE_FIELDS = STREAM_GATE_SELECT;

/**
 * The direct stream (and event) behind a game's chat, or null for a game with no
 * direct stream. Found by the game first, so a token can't dodge the gate by naming
 * another slug; the token's slug only picks the event.
 */
async function chatContext(gameId: string, tokenSlug: string): Promise<ParticipantContext | null> {
  const { parentSlug, eventSlug } = parseDirectKey(tokenSlug);
  const stream =
    (await prisma.directStream.findUnique({ where: { gameId }, select: STREAM_GATE_FIELDS })) ??
    (await prisma.directStream.findUnique({ where: { slug: parentSlug }, select: STREAM_GATE_FIELDS }));
  if (!stream) return null;
  const event = eventSlug && parentSlug === stream.slug
    ? await prisma.directStreamEvent.findUnique({
        where: { directStreamId_eventSlug: { directStreamId: stream.id, eventSlug } },
        select: { id: true, chatEnabled: true, paywallEnabled: true, allowViewerScoreEdit: true, allowViewerNameEdit: true },
      })
    : null;
  return { parentSlug: stream.slug, stream, event };
}

/** Chat is for people who may be there: the coach's switch on, and paid on a paywalled game. */
async function requireChatAccess(
  req: ViewerAuthRequest,
  gameId: string,
  tokenSlug: string,
  options: { viewerToken?: string; accessToken?: string | null } = {},
): Promise<void> {
  const ctx = await chatContext(gameId, tokenSlug);
  if (!ctx) return;
  await authorizeParticipant(req, ctx, 'chat', options);
}

const SendMessageSchema = z.object({
  message: z.string().min(1).max(240),
});

/**
 * POST /api/public/games/:gameId/chat/messages
 * 
 * Send a new chat message (requires viewer auth).
 */
router.post(
  '/games/:gameId/chat/messages',
  requireViewerAuth,
  requireGameMatch,
  validateRequest({ body: SendMessageSchema }),
  (req: ViewerAuthRequest, res, next) => {
    void (async () => {
      try {
        const gameId = requireGameId(req);
        const viewerId = requireViewerId(req);
        const displayName = req.displayName!;
        const { message } = req.body as z.infer<typeof SendMessageSchema>;
        await requireChatAccess(req, gameId, req.slug ?? '');

        const chatService = getChatService();
        const result = await chatService.sendMessage({
          gameId,
          viewerId,
          displayName,
          message,
        });

        logger.info(
          { gameId, viewerId, messageId: result.message.id },
          'Chat message sent'
        );

        res.json(result.message);
      } catch (error) {
        next(error);
      }
    })();
  }
);

/**
 * GET /api/public/games/:gameId/chat/stream
 * 
 * SSE stream for real-time chat (requires viewer auth via query param).
 * Query param: ?token=<viewerToken>
 */
router.get(
  '/games/:gameId/chat/stream',
  (req: ViewerAuthRequest, res: Response, next) => {
    void (async () => {
      try {
        const { gameId } = req.params;
        const token = req.query.token as string | undefined;

        if (!gameId || !token) {
          throw new UnauthorizedError('Game ID and token required');
        }

        // Verify token and extract claims
        let claims;
        try {
          claims = verifyViewerToken(token);
        } catch (error) {
          throw new UnauthorizedError('Invalid or expired token');
        }

        // Verify token is for this game
        if (claims.gameId !== gameId) {
          throw new UnauthorizedError('Token not valid for this game');
        }

        // EventSource can't send headers, so the paid entitlement comes as ?access=
        const access = typeof req.query.access === 'string' ? req.query.access : null;
        await requireChatAccess(req, gameId, claims.slug, { viewerToken: token, accessToken: access });

        // Set SSE headers
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx buffering

        logger.info(
          { gameId, viewerId: claims.viewerId },
          'Chat SSE connection established'
        );

        // Send initial snapshot
        const chatService = getChatService();
        const snapshot = await chatService.getGameSnapshot(gameId, 50);

        res.write(`event: chat_snapshot\n`);
        res.write(`data: ${JSON.stringify(snapshot)}\n\n`);

        // Subscribe to new messages
        const pubsub = getChatPubSub();
        const unsubscribe = pubsub.subscribe(gameId, (msg) => {
          res.write(`event: chat_message\n`);
          res.write(`data: ${JSON.stringify(msg)}\n\n`);
        });

        // Subscribe to admin broadcasts
        const unsubBroadcast = pubsub.subscribeBroadcast(gameId, (payload) => {
          res.write(`event: admin_broadcast\n`);
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        });

        const { getGameEventPubSub } = await import('../lib/game-event-pubsub');
        const unsubGameEvent = getGameEventPubSub().subscribe(gameId, (payload) => {
          res.write(`event: game_event\n`);
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        });

        // Keep connection alive with ping every 30s
        const pingInterval = setInterval(() => {
          res.write(`: ping\n\n`);
        }, 30000);

        // Cleanup on disconnect
        req.on('close', () => {
          clearInterval(pingInterval);
          unsubscribe();
          unsubBroadcast();
          unsubGameEvent();
          logger.info(
            { gameId, viewerId: claims.viewerId },
            'Chat SSE connection closed'
          );
        });
      } catch (error) {
        next(error);
      }
    })();
  }
);

export function createPublicGameChatRouter(): Router {
  return router;
}

// For testing
export function setChatService(service: ChatService): void {
  chatServiceInstance = service;
}


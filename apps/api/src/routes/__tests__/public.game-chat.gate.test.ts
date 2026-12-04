/**
 * Chat on a direct stream: the coach's chat switch, and a ticket on a paywalled game.
 */
import express, { type Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '../../lib/prisma';
import { generateViewerToken } from '../../lib/viewer-jwt';
import { errorHandler } from '../../middleware/errorHandler';
import type { ChatService } from '../../services/ChatService';
import { createPublicGameChatRouter, setChatService } from '../public.game-chat';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    directStream: { findUnique: vi.fn() },
    directStreamEvent: { findUnique: vi.fn() },
    entitlement: { findUnique: vi.fn() },
  },
}));

type Mock = ReturnType<typeof vi.fn>;
const db = prisma as unknown as {
  directStream: { findUnique: Mock };
  entitlement: { findUnique: Mock };
};

const sendMessage = vi.fn();
setChatService({
  sendMessage,
  getGameSnapshot: vi.fn().mockResolvedValue({ gameId: 'game-1', messages: [], total: 0 }),
} as unknown as ChatService);

const STREAM = {
  id: 'ds-1',
  slug: 'tchs',
  paywallEnabled: true,
  chatEnabled: true,
  allowViewerScoreEdit: false,
  allowViewerNameEdit: false,
  allowAnonymousScoreEdit: false,
};

function app(): Express {
  const a = express();
  a.use(express.json());
  a.use('/api/public', createPublicGameChatRouter());
  a.use(errorHandler);
  return a;
}

const token = (coach?: boolean) =>
  generateViewerToken({ viewerId: 'viewer-1', gameId: 'game-1', slug: 'tchs', displayName: 'Acel P.', coach });

const send = (viewerToken: string, ticket?: string) => {
  const r = request(app())
    .post('/api/public/games/game-1/chat/messages')
    .set('Authorization', `Bearer ${viewerToken}`)
    .send({ message: 'Go Tigers!' });
  return ticket ? r.set('x-fieldview-access', ticket) : r;
};

beforeEach(() => {
  vi.clearAllMocks();
  db.directStream.findUnique.mockResolvedValue(STREAM);
  db.entitlement.findUnique.mockImplementation(({ where }: { where: { tokenId: string } }) =>
    Promise.resolve(
      where.tokenId === 'ticket-1'
        ? { status: 'active', validTo: new Date(Date.now() + 3_600_000), purchase: { directStreamId: 'ds-1' } }
        : null,
    ),
  );
  sendMessage.mockResolvedValue({ message: { id: 'm-1', message: 'Go Tigers!' } });
});

describe('chat on a paywalled game', () => {
  it('refuses a signed-in viewer without a ticket', async () => {
    const res = await send(token());
    expect(res.status).toBe(403);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('lets a paid viewer chat', async () => {
    const res = await send(token(), 'ticket-1');
    expect(res.status).toBe(200);
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Acel P.' }));
  });

  it('lets the coach chat without a ticket', async () => {
    expect((await send(token(true))).status).toBe(200);
  });

  it('refuses everyone but the coach when chat is off', async () => {
    db.directStream.findUnique.mockResolvedValue({ ...STREAM, chatEnabled: false });
    expect((await send(token(), 'ticket-1')).status).toBe(403);
    expect((await send(token(true))).status).toBe(200);
  });

  it('finds the stream by the game, not by the slug in the token', async () => {
    await send(token(), 'ticket-1');
    expect(db.directStream.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { gameId: 'game-1' } }));
  });

  it('refuses the live chat feed without a ticket', async () => {
    const res = await request(app()).get(`/api/public/games/game-1/chat/stream?token=${encodeURIComponent(token())}`);
    expect(res.status).toBe(403);
  });
});

describe('chat on a free game', () => {
  it('lets a signed-in viewer chat', async () => {
    db.directStream.findUnique.mockResolvedValue({ ...STREAM, paywallEnabled: false });
    expect((await send(token())).status).toBe(200);
  });
});

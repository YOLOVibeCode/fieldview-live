/**
 * Chat is per page: the team page has its own chat, and so does each game of the team.
 * The whole path runs here (route, service, pub/sub, live feed); only the database is faked.
 */
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { GameChatMessage } from '@prisma/client';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemoryChatPubSub, setChatPubSub } from '../../lib/chat-pubsub';
import { prisma } from '../../lib/prisma';
import { generateViewerToken } from '../../lib/viewer-jwt';
import { errorHandler } from '../../middleware/errorHandler';
import type { ChatMessageData, IChatReader, IChatWriter } from '../../repositories/IChatRepository';
import { ChatService } from '../../services/ChatService';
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
  directStreamEvent: { findUnique: Mock };
};

const STREAM = {
  id: 'ds-1',
  slug: 'tchs',
  paywallEnabled: false,
  chatEnabled: true,
  allowViewerScoreEdit: false,
  allowViewerNameEdit: false,
  allowAnonymousScoreEdit: false,
  allowViewerReporting: false,
};
const GAMES: Record<string, string> = { 'game-a': 'ev-a', 'game-b': 'ev-b' };

/** The chat table, in memory, with the same room rules as ChatRepository. */
class FakeChatStore implements IChatReader, IChatWriter {
  rows: GameChatMessage[] = [];

  private inRoom(row: GameChatMessage, eventId?: string | null): boolean {
    if (eventId === undefined) return true;
    if (eventId === null) return row.directStreamEventId === null;
    return row.directStreamEventId === eventId || row.kind === 'game_event';
  }

  getRecentMessages(gameId: string, limit = 50, eventId?: string | null): Promise<GameChatMessage[]> {
    return Promise.resolve(
      this.rows.filter((r) => r.gameId === gameId && this.inRoom(r, eventId)).reverse().slice(0, limit),
    );
  }
  countMessages(gameId: string, eventId?: string | null): Promise<number> {
    return Promise.resolve(this.rows.filter((r) => r.gameId === gameId && this.inRoom(r, eventId)).length);
  }
  getMessagesByViewer(): Promise<GameChatMessage[]> {
    return Promise.resolve([]);
  }
  getMessageById(): Promise<GameChatMessage | null> {
    return Promise.resolve(null);
  }
  createMessage(data: ChatMessageData): Promise<GameChatMessage> {
    const row = {
      id: `m-${this.rows.length + 1}`,
      gameId: data.gameId,
      viewerId: data.viewerId,
      displayName: data.displayName,
      message: data.message,
      kind: data.kind ?? 'text',
      metadata: null,
      createdAt: new Date(),
      directStreamId: data.directStreamId ?? null,
      directStreamEventId: data.directStreamEventId ?? null,
    } as GameChatMessage;
    this.rows.push(row);
    return Promise.resolve(row);
  }
  deleteMessage(): Promise<void> {
    return Promise.resolve();
  }
  deleteGameMessages(): Promise<number> {
    return Promise.resolve(0);
  }
  updateMessageMetadata(): Promise<void> {
    return Promise.resolve();
  }
}

let store: FakeChatStore;
let server: Server;
let base: string;
const feeds: Array<{ stop: () => void }> = [];

const tokenFor = (slug: string, name = 'Acel P.') =>
  generateViewerToken({ viewerId: `viewer-${name}`, gameId: 'game-1', slug, displayName: name });

const send = (token: string, message: string, pageSlug?: string) =>
  request(base)
    .post(`/api/public/games/game-1/chat/messages${pageSlug ? `?slug=${encodeURIComponent(pageSlug)}` : ''}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ message });

/** Opens the live feed the way a page does and collects what arrives. */
async function openFeed(token: string, pageSlug?: string) {
  const ctrl = new AbortController();
  const url = `${base}/api/public/games/game-1/chat/stream?token=${encodeURIComponent(token)}${
    pageSlug ? `&slug=${encodeURIComponent(pageSlug)}` : ''
  }`;
  const res = await fetch(url, { signal: ctrl.signal });
  const feed = { status: res.status, text: '', stop: () => ctrl.abort() };
  feeds.push(feed);
  if (res.ok && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          feed.text += decoder.decode(value, { stream: true });
        }
      } catch {
        // Stopped by the test.
      }
    })();
    await until(() => feed.text.includes('chat_snapshot'));
  }
  return feed;
}

async function until(check: () => boolean, ms = 1500): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timed out waiting for the chat feed');
    await new Promise((r) => setTimeout(r, 10));
  }
}

const settle = () => new Promise((r) => setTimeout(r, 80));

beforeEach(async () => {
  vi.clearAllMocks();
  store = new FakeChatStore();
  const pubsub = new InMemoryChatPubSub();
  setChatPubSub(pubsub);
  setChatService(new ChatService(store, pubsub));

  db.directStream.findUnique.mockImplementation(({ where }: { where: { gameId?: string; slug?: string } }) =>
    Promise.resolve(where.gameId === 'game-1' || where.slug === 'tchs' ? STREAM : null),
  );
  db.directStreamEvent.findUnique.mockImplementation(
    ({ where }: { where: { directStreamId_eventSlug: { eventSlug: string } } }) => {
      const id = GAMES[where.directStreamId_eventSlug.eventSlug];
      return Promise.resolve(
        id ? { id, chatEnabled: null, paywallEnabled: null, allowViewerScoreEdit: null, allowViewerNameEdit: null } : null,
      );
    },
  );

  const app = express();
  app.use(express.json());
  app.use('/api/public', createPublicGameChatRouter());
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  feeds.splice(0).forEach((f) => f.stop());
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('each page has its own chat', () => {
  it('keeps a message on the game it was sent on', async () => {
    const gameA = await openFeed(tokenFor('tchs/game-a'), 'tchs/game-a');
    const gameB = await openFeed(tokenFor('tchs/game-b', 'Bea R.'), 'tchs/game-b');
    const team = await openFeed(tokenFor('tchs', 'Cy T.'), 'tchs');

    const res = await send(tokenFor('tchs/game-a'), 'Go Tigers!', 'tchs/game-a');
    expect(res.status).toBe(200);

    await until(() => gameA.text.includes('Go Tigers!'));
    await settle();
    expect(gameB.text).not.toContain('Go Tigers!');
    expect(team.text).not.toContain('Go Tigers!');
    expect(store.rows[0]).toMatchObject({ directStreamEventId: 'ev-a', directStreamId: 'ds-1' });
  });

  it('gives the team page its own chat', async () => {
    const gameA = await openFeed(tokenFor('tchs/game-a'), 'tchs/game-a');
    const team = await openFeed(tokenFor('tchs', 'Cy T.'), 'tchs');

    await send(tokenFor('tchs', 'Cy T.'), 'See you Saturday', 'tchs').expect(200);

    await until(() => team.text.includes('See you Saturday'));
    await settle();
    expect(gameA.text).not.toContain('See you Saturday');
    expect(store.rows[0]?.directStreamEventId).toBeNull();
  });

  it('opens a page with that page\'s history only', async () => {
    await send(tokenFor('tchs/game-a'), 'from game A', 'tchs/game-a').expect(200);
    await send(tokenFor('tchs/game-b'), 'from game B', 'tchs/game-b').expect(200);
    await send(tokenFor('tchs'), 'from the team page', 'tchs').expect(200);

    const gameB = await openFeed(tokenFor('tchs/game-b'), 'tchs/game-b');
    expect(gameB.text).toContain('from game B');
    expect(gameB.text).not.toContain('from game A');
    expect(gameB.text).not.toContain('from the team page');

    const team = await openFeed(tokenFor('tchs'), 'tchs');
    expect(team.text).toContain('from the team page');
    expect(team.text).not.toContain('from game');
  });

  it('follows the page being watched, not the page the viewer signed in on', async () => {
    // One sign-in works on every page of the team, so the token still names game A.
    const signedInOnA = tokenFor('tchs/game-a');
    const gameB = await openFeed(signedInOnA, 'tchs/game-b');

    await send(signedInOnA, 'now watching B', 'tchs/game-b').expect(200);

    await until(() => gameB.text.includes('now watching B'));
    expect(store.rows[0]?.directStreamEventId).toBe('ev-b');
  });

  it('uses the page the viewer signed in on when an older page sends no slug', async () => {
    await send(tokenFor('tchs/game-a'), 'old page', undefined).expect(200);
    expect(store.rows[0]?.directStreamEventId).toBe('ev-a');
  });

  it('ignores a page on another team', async () => {
    await send(tokenFor('tchs/game-a'), 'hello', 'other-team/game-b').expect(200);
    expect(store.rows[0]?.directStreamEventId).toBe('ev-a');
  });

  it('refuses a game page that does not exist', async () => {
    const res = await send(tokenFor('tchs'), 'hello', 'tchs/no-such-game');
    expect(res.status).toBe(404);
    expect(store.rows).toHaveLength(0);

    const feed = await openFeed(tokenFor('tchs'), 'tchs/no-such-game');
    expect(feed.status).toBe(404);
  });

  it('shows the team\'s crowd-report cards on a game page too', async () => {
    // Reports are kept per team (not per game), so their cards have no game of their own.
    await store.createMessage({ gameId: 'game-1', viewerId: 'v', displayName: 'Acel P.', message: 'Goal', kind: 'game_event' });
    const gameA = await openFeed(tokenFor('tchs/game-a'), 'tchs/game-a');
    expect(gameA.text).toContain('game_event');
  });
});

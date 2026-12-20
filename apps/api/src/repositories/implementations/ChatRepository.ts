/**
 * Chat Repository Implementation
 *
 * Prisma-based repository for GameChatMessage operations.
 */

import type { PrismaClient, GameChatMessage, Prisma } from '@prisma/client';
import type {
  IChatReader,
  IChatWriter,
  ChatMessageData,
} from '../IChatRepository';

/**
 * The messages of one chat room (see lib/chat-room).
 * A game page also shows the team's crowd-report cards: reports are kept per team, not per game.
 */
function roomWhere(gameId: string, eventId?: string | null): Prisma.GameChatMessageWhereInput {
  if (eventId === undefined) return { gameId };
  if (eventId === null) return { gameId, directStreamEventId: null };
  return { gameId, OR: [{ directStreamEventId: eventId }, { kind: 'game_event' }] };
}

export class ChatRepository implements IChatReader, IChatWriter {
  constructor(private prisma: PrismaClient) {}

  async getRecentMessages(gameId: string, limit: number = 50, eventId?: string | null): Promise<GameChatMessage[]> {
    return this.prisma.gameChatMessage.findMany({
      where: roomWhere(gameId, eventId),
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getMessagesByViewer(viewerId: string, limit: number = 50): Promise<GameChatMessage[]> {
    return this.prisma.gameChatMessage.findMany({
      where: { viewerId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getMessageById(id: string): Promise<GameChatMessage | null> {
    return this.prisma.gameChatMessage.findUnique({
      where: { id },
    });
  }

  async countMessages(gameId: string, eventId?: string | null): Promise<number> {
    return this.prisma.gameChatMessage.count({
      where: roomWhere(gameId, eventId),
    });
  }

  async createMessage(data: ChatMessageData): Promise<GameChatMessage> {
    return this.prisma.gameChatMessage.create({
      data: {
        gameId: data.gameId,
        viewerId: data.viewerId,
        displayName: data.displayName,
        message: data.message,
        directStreamId: data.directStreamId, // 🆕 Preserve link to DirectStream
        directStreamEventId: data.directStreamEventId ?? undefined,
        kind: data.kind ?? 'text',
        metadata: data.metadata as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async deleteMessage(id: string): Promise<void> {
    await this.prisma.gameChatMessage.delete({
      where: { id },
    });
  }

  async deleteGameMessages(gameId: string): Promise<number> {
    const result = await this.prisma.gameChatMessage.deleteMany({
      where: { gameId },
    });
    return result.count;
  }

  async updateMessageMetadata(id: string, metadata: Record<string, unknown>): Promise<void> {
    await this.prisma.gameChatMessage.update({
      where: { id },
      data: { metadata: metadata as Prisma.InputJsonValue },
    });
  }
}


/**
 * Chat Service Interfaces (ISP)
 *
 * Business logic layer for chat operations.
 */

import type { GameChatMessage } from '@prisma/client';

export interface ChatSnapshot {
  gameId: string;
  messages: GameChatMessage[];
  total: number;
}

export interface SendMessageInput {
  gameId: string;
  viewerId: string;
  displayName: string;
  message: string;
  /** The game page's chat room; leave out (or null) for the team page's. */
  eventId?: string | null;
  /** The team page behind the game, kept on the message. */
  directStreamId?: string;
}

export interface SendMessageResult {
  message: GameChatMessage;
  broadcastNeeded: boolean;
}

/**
 * Chat Service Interface
 */
export interface IChatService {
  /**
   * Get recent messages snapshot for a game, or for one chat room of it
   * (eventId: null = the team page, an id = one game page).
   */
  getGameSnapshot(gameId: string, limit?: number, eventId?: string | null): Promise<ChatSnapshot>;

  /**
   * Send a new message (with validation and rate limiting)
   */
  sendMessage(input: SendMessageInput): Promise<SendMessageResult>;

  /**
   * Delete a message (moderation)
   */
  deleteMessage(messageId: string): Promise<void>;
}


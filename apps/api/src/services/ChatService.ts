/**
 * Chat Service Implementation
 * 
 * Business logic for game chat with validation and pubsub.
 */

import type { IChatReader, IChatWriter } from '../repositories/IChatRepository';
import type { IChatPubSub } from '../lib/chat-pubsub';
import type {
  IChatService,
  ChatSnapshot,
  SendMessageInput,
  SendMessageResult,
} from './IChatService';
import { chatRoomKey } from '../lib/chat-room';
import { BadRequestError } from '../lib/errors';

export class ChatService implements IChatService {
  constructor(
    private chatRepo: IChatReader & IChatWriter,
    private pubsub: IChatPubSub
  ) {}

  async getGameSnapshot(gameId: string, limit: number = 50, eventId?: string | null): Promise<ChatSnapshot> {
    const messages = await this.chatRepo.getRecentMessages(gameId, limit, eventId);
    const total = await this.chatRepo.countMessages(gameId, eventId);

    return {
      gameId,
      messages,
      total,
    };
  }

  async sendMessage(input: SendMessageInput): Promise<SendMessageResult> {
    // Validate message
    const trimmed = input.message.trim();
    
    if (trimmed.length < 1) {
      throw new BadRequestError('Message cannot be empty');
    }
    
    if (trimmed.length > 240) {
      throw new BadRequestError('Message cannot exceed 240 characters');
    }

    // Create message
    const message = await this.chatRepo.createMessage({
      gameId: input.gameId,
      viewerId: input.viewerId,
      displayName: input.displayName,
      message: trimmed,
      directStreamId: input.directStreamId,
      directStreamEventId: input.eventId ?? undefined,
    });

    // Broadcast to everyone in the same room: the team page, or this one game
    await this.pubsub.publish(chatRoomKey({ gameId: input.gameId, eventId: input.eventId }), message);

    return {
      message,
      broadcastNeeded: true,
    };
  }

  async deleteMessage(messageId: string): Promise<void> {
    await this.chatRepo.deleteMessage(messageId);
  }
}


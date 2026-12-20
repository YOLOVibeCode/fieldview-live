/**
 * Server-Sent Events (SSE) Message Transport
 * 
 * Production implementation of IMessageTransport using SSE for real-time chat.
 * 
 * ## Features
 * - Real-time message delivery via EventSource
 * - Automatic reconnection on connection loss
 * - Multiple handler subscriptions (pub/sub pattern)
 * - Clean resource management
 * 
 * ## Usage
 * ```typescript
 * const transport = new SSEMessageTransport();
 * 
 * // Subscribe to events before connecting
 * transport.onSnapshot((snapshot) => {
 *   console.log('Initial messages:', snapshot.messages);
 * });
 * 
 * transport.onMessage((msg) => {
 *   console.log('New message:', msg);
 * });
 * 
 * transport.onConnectionChange((connected) => {
 *   console.log('Connected:', connected);
 * });
 * 
 * // Connect to chat
 * await transport.connect('game-123', 'viewer-token-abc');
 * 
 * // Send a message
 * await transport.sendMessage('Hello everyone!');
 * 
 * // Cleanup
 * transport.disconnect();
 * ```
 */

import type {
  IMessageTransport,
  ChatMessageEvent,
  ChatSnapshotEvent,
  AdminBroadcastEvent,
  UnsubscribeFn,
} from './IMessageTransport';
import type { GameEventPayload } from '@fieldview/data-model';
import { apiRequest } from '@/lib/api-client';
import { ACCESS_TOKEN_HEADER, accessTokenForSlug, accessTokenForViewerToken } from '@/lib/paywall-access';
import { errorStatus, getParticipationMessage } from '@/lib/error-messages';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4301';

/**
 * SSE-based message transport for production use
 */
export class SSEMessageTransport implements IMessageTransport {
  private eventSource: EventSource | null = null;
  private gameId: string | null = null;
  private viewerToken: string | null = null;
  /** The page being watched (`team` or `team/game`): it picks the chat room. */
  private pageSlug: string | null = null;
  
  // Handler sets for pub/sub pattern
  private messageHandlers = new Set<(msg: ChatMessageEvent) => void>();
  private snapshotHandlers = new Set<(snapshot: ChatSnapshotEvent) => void>();
  private connectionHandlers = new Set<(connected: boolean) => void>();
  private errorHandlers = new Set<(error: Error) => void>();
  private adminBroadcastHandlers = new Set<(payload: AdminBroadcastEvent) => void>();
  private gameEventHandlers = new Set<(payload: GameEventPayload) => void>();
  
  /**
   * Connect to chat via SSE stream
   */
  async connect(gameId: string, viewerToken: string, pageSlug?: string | null): Promise<void> {
    // Clean up any existing connection
    this.disconnect();
    
    this.gameId = gameId;
    this.viewerToken = viewerToken;
    this.pageSlug = pageSlug || null;
    
    // A paywalled game's chat needs the ticket too. EventSource can't send headers, so it goes in the query.
    const access = this.accessToken();
    const url = `${API_URL}/api/public/games/${gameId}/chat/stream?token=${encodeURIComponent(viewerToken)}${
      this.pageSlug ? `&slug=${encodeURIComponent(this.pageSlug)}` : ''
    }${access ? `&access=${encodeURIComponent(access)}` : ''}`;
    
    this.eventSource = new EventSource(url);
    
    // Connection opened
    this.eventSource.onopen = () => {
      console.log('[SSETransport] Connected to chat stream');
      this.notifyConnectionChange(true);
    };
    
    // Receive initial snapshot
    this.eventSource.addEventListener('chat_snapshot', (e: MessageEvent) => {
      try {
        const snapshot: ChatSnapshotEvent = JSON.parse(e.data);
        console.log('[SSETransport] Received snapshot:', snapshot.messages?.length || 0, 'messages');
        this.notifySnapshot(snapshot);
      } catch (err) {
        console.error('[SSETransport] Failed to parse snapshot:', err);
        this.notifyError(new Error('Failed to parse chat snapshot'));
      }
    });
    
    // Receive new messages
    this.eventSource.addEventListener('chat_message', (e: MessageEvent) => {
      try {
        const message: ChatMessageEvent = JSON.parse(e.data);
        console.log('[SSETransport] Received message:', message.id);
        this.notifyMessage(message);
      } catch (err) {
        console.error('[SSETransport] Failed to parse message:', err);
        this.notifyError(new Error('Failed to parse chat message'));
      }
    });

    // Receive admin broadcasts
    this.eventSource.addEventListener('admin_broadcast', (e: MessageEvent) => {
      try {
        const payload: AdminBroadcastEvent = JSON.parse(e.data);
        console.log('[SSETransport] Received admin broadcast');
        this.notifyAdminBroadcast(payload);
      } catch (err) {
        console.error('[SSETransport] Failed to parse admin broadcast:', err);
      }
    });

    this.eventSource.addEventListener('game_event', (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data) as GameEventPayload;
        this.notifyGameEvent(payload);
      } catch (err) {
        console.error('[SSETransport] Failed to parse game event:', err);
      }
    });

    // Keep-alive ping (no action needed)
    this.eventSource.addEventListener('ping', () => {
      // Heartbeat to keep connection alive
    });
    
    // Connection error
    this.eventSource.onerror = () => {
      console.error('[SSETransport] Connection error');
      this.notifyConnectionChange(false);
      this.notifyError(new Error('Connection lost. Reconnecting...'));
      // EventSource will automatically attempt to reconnect
    };
  }
  
  /**
   * Disconnect and clean up resources
   */
  disconnect(): void {
    if (this.eventSource) {
      console.log('[SSETransport] Disconnecting from chat stream');
      this.eventSource.close();
      this.eventSource = null;
      this.notifyConnectionChange(false);
    }
    
    this.gameId = null;
    this.viewerToken = null;
    this.pageSlug = null;
  }

  /** The ticket for the page being watched, else for the page the viewer signed in on. */
  private accessToken(): string | null {
    return (
      (this.pageSlug ? accessTokenForSlug(this.pageSlug) : null) ?? accessTokenForViewerToken(this.viewerToken)
    );
  }
  
  /**
   * Send a message to the chat
   */
  async sendMessage(text: string): Promise<ChatMessageEvent> {
    if (!this.gameId || !this.viewerToken) {
      throw new Error('Not connected. Call connect() first.');
    }
    
    try {
      const access = this.accessToken();
      return await apiRequest<ChatMessageEvent>(
        `/api/public/games/${this.gameId}/chat/messages${
          this.pageSlug ? `?slug=${encodeURIComponent(this.pageSlug)}` : ''
        }`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.viewerToken}`,
            ...(access ? { [ACCESS_TOKEN_HEADER]: access } : {}),
          },
          body: JSON.stringify({ message: text }),
        }
      );
    } catch (error) {
      // The reason the server gave, and its status, so the page can ask for a name again on 401.
      throw Object.assign(new Error(getParticipationMessage(error)), { status: errorStatus(error) });
    }
  }
  
  /**
   * Subscribe to new messages
   */
  onMessage(handler: (msg: ChatMessageEvent) => void): UnsubscribeFn {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }
  
  /**
   * Subscribe to initial snapshot
   */
  onSnapshot(handler: (snapshot: ChatSnapshotEvent) => void): UnsubscribeFn {
    this.snapshotHandlers.add(handler);
    return () => this.snapshotHandlers.delete(handler);
  }
  
  /**
   * Subscribe to connection status changes
   */
  onConnectionChange(handler: (connected: boolean) => void): UnsubscribeFn {
    this.connectionHandlers.add(handler);
    return () => this.connectionHandlers.delete(handler);
  }
  
  /**
   * Subscribe to errors
   */
  onError(handler: (error: Error) => void): UnsubscribeFn {
    this.errorHandlers.add(handler);
    return () => this.errorHandlers.delete(handler);
  }

  /**
   * Subscribe to admin broadcast events
   */
  onAdminBroadcast(handler: (payload: AdminBroadcastEvent) => void): UnsubscribeFn {
    this.adminBroadcastHandlers.add(handler);
    return () => this.adminBroadcastHandlers.delete(handler);
  }

  onGameEvent(handler: (payload: GameEventPayload) => void): UnsubscribeFn {
    this.gameEventHandlers.add(handler);
    return () => this.gameEventHandlers.delete(handler);
  }

  // Private notification methods
  
  private notifyMessage(msg: ChatMessageEvent): void {
    this.messageHandlers.forEach((handler) => {
      try {
        handler(msg);
      } catch (err) {
        console.error('[SSETransport] Error in message handler:', err);
      }
    });
  }
  
  private notifySnapshot(snapshot: ChatSnapshotEvent): void {
    this.snapshotHandlers.forEach((handler) => {
      try {
        handler(snapshot);
      } catch (err) {
        console.error('[SSETransport] Error in snapshot handler:', err);
      }
    });
  }
  
  private notifyConnectionChange(connected: boolean): void {
    this.connectionHandlers.forEach((handler) => {
      try {
        handler(connected);
      } catch (err) {
        console.error('[SSETransport] Error in connection handler:', err);
      }
    });
  }
  
  private notifyError(error: Error): void {
    this.errorHandlers.forEach((handler) => {
      try {
        handler(error);
      } catch (err) {
        console.error('[SSETransport] Error in error handler:', err);
      }
    });
  }

  private notifyAdminBroadcast(payload: AdminBroadcastEvent): void {
    this.adminBroadcastHandlers.forEach((handler) => {
      try {
        handler(payload);
      } catch (err) {
        console.error('[SSETransport] Error in admin broadcast handler:', err);
      }
    });
  }

  private notifyGameEvent(payload: GameEventPayload): void {
    this.gameEventHandlers.forEach((handler) => {
      try {
        handler(payload);
      } catch (err) {
        console.error('[SSETransport] Error in game event handler:', err);
      }
    });
  }
}


/**
 * Chat rooms.
 *
 * A team page and each of its games share one Game row (the team page's), so the
 * game id alone can't tell their chats apart. The room adds the game page:
 *
 *   eventId undefined  a game with no team page behind it: every message of the game
 *   eventId null       the team page's own chat
 *   eventId <uuid>     one game page's chat
 */

export interface ChatRoom {
  gameId: string;
  eventId?: string | null;
}

/** The pub/sub channel for a room. The team page keeps the bare game id. */
export function chatRoomKey(room: ChatRoom): string {
  return room.eventId ? `${room.gameId}:${room.eventId}` : room.gameId;
}

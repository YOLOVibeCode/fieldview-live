/**
 * Deleting one game page for good takes that game's chat with it.
 *
 * A message's link to its game is cleared when the game goes (so that deleting a whole
 * team page keeps its chat). A message with no game belongs to the team page's own chat,
 * so without this the deleted game's messages would turn up in the team chat.
 */
import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { DirectStreamEventRepository } from '../DirectStreamEventRepository';

describe('DirectStreamEventRepository.hardDelete', () => {
  it("removes the game's chat and the game page together, chat first", async () => {
    const steps: string[] = [];
    const prisma = {
      gameChatMessage: {
        deleteMany: vi.fn((args: unknown) => {
          steps.push('chat');
          return { step: 'chat', args };
        }),
      },
      directStreamEvent: {
        delete: vi.fn((args: unknown) => {
          steps.push('page');
          return { step: 'page', args };
        }),
      },
      $transaction: vi.fn().mockResolvedValue([{ count: 3 }, { id: 'event-1' }]),
    };

    await new DirectStreamEventRepository(prisma as unknown as PrismaClient).hardDelete('event-1');

    expect(prisma.gameChatMessage.deleteMany).toHaveBeenCalledWith({ where: { directStreamEventId: 'event-1' } });
    expect(prisma.directStreamEvent.delete).toHaveBeenCalledWith({ where: { id: 'event-1' } });
    // One transaction, in this order: either both happen or neither does.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith([
      { step: 'chat', args: { where: { directStreamEventId: 'event-1' } } },
      { step: 'page', args: { where: { id: 'event-1' } } },
    ]);
    expect(steps).toEqual(['chat', 'page']);
  });
});

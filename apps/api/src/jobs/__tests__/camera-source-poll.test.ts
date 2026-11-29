import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkAndPollCameraSources } from '../camera-source-poll';

const OWNER = 'owner-1';
const MINUTE = 60_000;

function event(startsAt: Date) {
  return {
    scheduledStartAt: startsAt,
    directStream: { ownerAccountId: OWNER },
  };
}

describe('checkAndPollCameraSources', () => {
  const findMany = vi.fn();
  const syncOwner = vi.fn(async () => undefined);
  const prisma = { directStreamEvent: { findMany } };

  beforeEach(() => {
    vi.resetAllMocks();
    syncOwner.mockResolvedValue(undefined);
  });

  it('runs one pass for a game that is on now, with no session left in memory', async () => {
    const now = new Date('2026-11-22T17:00:00.000Z');
    findMany.mockResolvedValue([event(new Date(now.getTime() - 15 * MINUTE))]);

    await checkAndPollCameraSources({ now, prisma, syncOwner });
    await checkAndPollCameraSources({ now, prisma, syncOwner });

    expect(syncOwner).toHaveBeenCalledTimes(2);
    expect(syncOwner).toHaveBeenCalledWith(OWNER);
  });

  it('still attaches after a redeploy mid-game (no in-memory poller)', async () => {
    const now = new Date('2026-11-22T17:15:00.000Z');
    findMany.mockResolvedValue([event(new Date(now.getTime() - 15 * MINUTE))]);

    await checkAndPollCameraSources({ now, prisma, syncOwner });

    expect(syncOwner).toHaveBeenCalledWith(OWNER);
  });

  it('ignores a game more than 20 minutes before kickoff', async () => {
    const now = new Date('2026-11-22T16:00:00.000Z');
    findMany.mockResolvedValue([]);

    await checkAndPollCameraSources({ now, prisma, syncOwner });

    expect(syncOwner).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          scheduledStartAt: {
            gte: new Date(now.getTime() - 3 * 60 * MINUTE),
            lte: new Date(now.getTime() + 20 * MINUTE),
          },
        }),
      })
    );
  });

  it('polls a game 40 minutes in only on a five-minute tick', async () => {
    const kickoff = new Date('2026-11-22T16:20:00.000Z');
    findMany.mockResolvedValue([event(kickoff)]);

    await checkAndPollCameraSources({
      now: new Date('2026-11-22T17:01:00.000Z'),
      prisma,
      syncOwner,
    });
    expect(syncOwner).not.toHaveBeenCalled();

    await checkAndPollCameraSources({
      now: new Date('2026-11-22T17:00:00.000Z'),
      prisma,
      syncOwner,
    });
    expect(syncOwner).toHaveBeenCalledTimes(1);
  });
});

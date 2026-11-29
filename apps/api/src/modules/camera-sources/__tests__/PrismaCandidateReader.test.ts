/**
 * PrismaCandidateReader: games on now, unpinned. A URL a person set is not a candidate.
 */

import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { PrismaCandidateReader } from '../matching/PrismaCandidateReader';

describe('PrismaCandidateReader', () => {
  it('reads only active, unpinned games in the attach window', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'ev-1',
        eventSlug: 'game-1',
        title: 'Game 1',
        streamUrl: null,
        directStream: { slug: 'tchs' },
      },
    ]);
    const now = new Date('2026-11-22T17:00:00.000Z');
    const reader = new PrismaCandidateReader(
      { directStreamEvent: { findMany } } as unknown as PrismaClient,
      () => now
    );

    const candidates = await reader.getCandidates('owner-1');

    expect(findMany).toHaveBeenCalledWith({
      where: {
        directStream: { ownerAccountId: 'owner-1' },
        status: 'active',
        streamUrlPinnedAt: null,
        scheduledStartAt: {
          gte: new Date(now.getTime() - 3 * 60 * 60 * 1000),
          lte: new Date(now.getTime() + 20 * 60 * 1000),
        },
      },
      include: { directStream: { select: { slug: true } } },
    });
    expect(candidates).toEqual([
      { eventId: 'ev-1', eventSlug: 'game-1', title: 'Game 1', directStreamSlug: 'tchs', currentStreamUrl: null },
    ]);
  });
});

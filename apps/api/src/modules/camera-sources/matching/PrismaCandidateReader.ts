/**
 * Games on now for the camera attach job. Pinned pages stay until a person changes them.
 */

import type { PrismaClient } from '@prisma/client';

import type { ICandidateReader, MatchCandidate } from '../interfaces';
import { attachWindow } from './attachWindows';

export class PrismaCandidateReader implements ICandidateReader {
  constructor(
    private prisma: PrismaClient,
    private clock: () => Date = () => new Date()
  ) {}

  async getCandidates(ownerAccountId: string): Promise<MatchCandidate[]> {
    const events = await this.prisma.directStreamEvent.findMany({
      where: {
        directStream: { ownerAccountId },
        status: 'active',
        streamUrlPinnedAt: null,
        scheduledStartAt: attachWindow(this.clock()),
      },
      include: {
        directStream: { select: { slug: true } },
      },
    });

    return events.map((e) => ({
      eventId: e.id,
      eventSlug: e.eventSlug,
      title: e.title,
      directStreamSlug: e.directStream.slug,
      currentStreamUrl: e.streamUrl,
    }));
  }
}

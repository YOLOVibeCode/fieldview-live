/**
 * Concrete Prisma Implementations of Stream Reminder Interfaces
 *
 * Adapts Prisma to the ISP interfaces for the reminder cron job.
 */

import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  IStreamReminderReader,
  IReminderRecipientReader,
  IStreamReminderWriter,
  StreamReminderCandidate,
  ReminderRecipient,
} from './stream-reminder.interfaces';
import { StreamReminderService } from './stream-reminder.service';
import type { IEmailProvider } from '../lib/email/IEmailProvider';

/**
 * Reminder targets are team pages (their own start time) or single games. A game's id is prefixed
 * so the reminder service, which only knows ids, can carry both.
 */
const EVENT_PREFIX = 'event:';
const asEventTarget = (eventId: string) => `${EVENT_PREFIX}${eventId}`;
const eventIdOf = (target: string): string | null =>
  target.startsWith(EVENT_PREFIX) ? target.slice(EVENT_PREFIX.length) : null;

export class PrismaStreamReminderReader implements IStreamReminderReader {
  constructor(private prisma: PrismaClient) {}

  async findStreamsNeedingReminders(
    windowStart: Date,
    windowEnd: Date,
  ): Promise<StreamReminderCandidate[]> {
    const streams = await this.prisma.directStream.findMany({
      where: {
        scheduledStartAt: { gte: windowStart, lte: windowEnd },
        reminderSentAt: null,
        sendReminders: true,
        status: 'active',
      },
    });

    const games = await this.prisma.directStreamEvent.findMany({
      where: {
        scheduledStartAt: { gte: windowStart, lte: windowEnd },
        reminderSentAt: null,
        status: 'active',
        directStream: { status: 'active', sendReminders: true },
      },
      include: { directStream: { select: { slug: true, reminderMinutes: true } } },
    });

    return [
      ...streams.map((s) => ({
        id: s.id,
        slug: s.slug,
        title: s.title,
        scheduledStartAt: s.scheduledStartAt!,
        reminderMinutes: s.reminderMinutes,
        streamUrl: s.streamUrl,
      })),
      // A game's link is its page, never the raw stream, so the paywall still applies.
      ...games.map((g) => ({
        id: asEventTarget(g.id),
        slug: `${g.directStream.slug}/${g.eventSlug}`,
        title: g.title,
        scheduledStartAt: g.scheduledStartAt!,
        reminderMinutes: g.directStream.reminderMinutes,
        streamUrl: null,
      })),
    ];
  }
}

export class PrismaReminderRecipientReader implements IReminderRecipientReader {
  constructor(private prisma: PrismaClient) {}

  async getRecipients(target: string): Promise<ReminderRecipient[]> {
    const eventId = eventIdOf(target);
    let where: Prisma.DirectStreamRegistrationWhereInput = { directStreamId: target, wantsReminders: true };
    if (eventId) {
      const game = await this.prisma.directStreamEvent.findUnique({
        where: { id: eventId },
        select: { id: true, directStreamId: true },
      });
      if (!game) return [];
      // Registered for this game, or for the team in general.
      where = {
        directStreamId: game.directStreamId,
        wantsReminders: true,
        OR: [{ directStreamEventId: game.id }, { directStreamEventId: null }],
      };
    }

    const registrations = await this.prisma.directStreamRegistration.findMany({
      where,
      include: {
        viewerIdentity: true,
      },
    });

    const seen = new Set<string>();
    return registrations
      .filter((r) => r.viewerIdentity.email && !r.viewerIdentity.email.includes('@guest.fieldview.live'))
      .filter((r) => !seen.has(r.viewerIdentityId) && seen.add(r.viewerIdentityId))
      .map((r) => ({
        viewerId: r.viewerIdentityId,
        email: r.viewerIdentity.email,
        firstName: r.viewerIdentity.firstName,
      }));
  }
}

export class PrismaStreamReminderWriter implements IStreamReminderWriter {
  constructor(private prisma: PrismaClient) {}

  async markReminderSent(streamId: string, sentAt: Date): Promise<void> {
    const eventId = eventIdOf(streamId);
    if (eventId) {
      await this.prisma.directStreamEvent.update({ where: { id: eventId }, data: { reminderSentAt: sentAt } });
      return;
    }
    await this.prisma.directStream.update({
      where: { id: streamId },
      data: { reminderSentAt: sentAt },
    });
  }
}

/**
 * Factory: create a fully-wired StreamReminderService
 */
export function createStreamReminderService(
  prisma: PrismaClient,
  emailProvider: IEmailProvider,
): StreamReminderService {
  return new StreamReminderService(
    new PrismaStreamReminderReader(prisma),
    new PrismaReminderRecipientReader(prisma),
    new PrismaStreamReminderWriter(prisma),
    emailProvider,
  );
}

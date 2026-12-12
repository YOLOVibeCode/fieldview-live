/**
 * Reminders for scheduled games: a team page that lists games has no start time of its own, so the
 * reminder has to come from each game. Parents registered for the game, or for the team in
 * general, get one; the link is the game page, never the raw stream.
 */
import type { PrismaClient } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PrismaReminderRecipientReader,
  PrismaStreamReminderReader,
  PrismaStreamReminderWriter,
} from '../stream-reminder.implementations';

const NOW = new Date('2026-12-18T01:00:00.000Z');
const IN_5 = new Date(NOW.getTime() + 5 * 60_000);

const db = {
  directStream: { findMany: vi.fn(), update: vi.fn() },
  directStreamEvent: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  directStreamRegistration: { findMany: vi.fn() },
};
const prisma = db as unknown as PrismaClient;

beforeEach(() => {
  vi.clearAllMocks();
  db.directStream.findMany.mockResolvedValue([]);
  db.directStreamEvent.findMany.mockResolvedValue([]);
  db.directStreamRegistration.findMany.mockResolvedValue([]);
});

describe('finding games that need a reminder', () => {
  it('lists a due game, linked to its game page and not the stream', async () => {
    db.directStreamEvent.findMany.mockResolvedValue([
      {
        id: 'g1',
        eventSlug: 'rovers',
        title: 'TCHS vs Rovers',
        scheduledStartAt: IN_5,
        streamUrl: 'https://secret.example.com/live.m3u8',
        directStream: { slug: 'tchs', reminderMinutes: 10 },
      },
    ]);

    const found = await new PrismaStreamReminderReader(prisma).findStreamsNeedingReminders(NOW, new Date(NOW.getTime() + 15 * 60_000));

    expect(found).toEqual([
      expect.objectContaining({
        id: 'event:g1',
        slug: 'tchs/rovers',
        title: 'TCHS vs Rovers',
        reminderMinutes: 10,
        streamUrl: null,
      }),
    ]);
  });

  it('only asks for active games in the window, not yet reminded, on a page with reminders on', async () => {
    const end = new Date(NOW.getTime() + 15 * 60_000);

    await new PrismaStreamReminderReader(prisma).findStreamsNeedingReminders(NOW, end);

    expect(db.directStreamEvent.findMany.mock.calls[0][0].where).toMatchObject({
      status: 'active',
      reminderSentAt: null,
      scheduledStartAt: { gte: NOW, lte: end },
      directStream: { status: 'active', sendReminders: true },
    });
  });

  it('still finds a team page that has its own start time', async () => {
    db.directStream.findMany.mockResolvedValue([
      { id: 's1', slug: 'tchs', title: 'TCHS', scheduledStartAt: IN_5, reminderMinutes: 5, streamUrl: null },
    ]);

    const found = await new PrismaStreamReminderReader(prisma).findStreamsNeedingReminders(NOW, new Date(NOW.getTime() + 15 * 60_000));

    expect(found.map((f) => f.id)).toEqual(['s1']);
  });
});

describe('who is reminded about a game', () => {
  const reg = (id: string, email: string) => ({
    viewerIdentityId: id,
    viewerIdentity: { email, firstName: 'A' },
  });

  it("includes the game's registrations and the team's general ones", async () => {
    db.directStreamEvent.findUnique.mockResolvedValue({ id: 'g1', directStreamId: 's1' });
    db.directStreamRegistration.findMany.mockResolvedValue([reg('v1', 'a@example.com')]);

    await new PrismaReminderRecipientReader(prisma).getRecipients('event:g1');

    expect(db.directStreamRegistration.findMany.mock.calls[0][0].where).toMatchObject({
      directStreamId: 's1',
      wantsReminders: true,
      OR: [{ directStreamEventId: 'g1' }, { directStreamEventId: null }],
    });
  });

  it('skips guest addresses and lists each person once', async () => {
    db.directStreamEvent.findUnique.mockResolvedValue({ id: 'g1', directStreamId: 's1' });
    db.directStreamRegistration.findMany.mockResolvedValue([
      reg('v1', 'a@example.com'),
      reg('v1', 'a@example.com'),
      reg('v2', 'anon-1@guest.fieldview.live'),
    ]);

    const got = await new PrismaReminderRecipientReader(prisma).getRecipients('event:g1');

    expect(got.map((r) => r.email)).toEqual(['a@example.com']);
  });

  it('gives nobody for a game that is gone', async () => {
    db.directStreamEvent.findUnique.mockResolvedValue(null);

    expect(await new PrismaReminderRecipientReader(prisma).getRecipients('event:gone')).toEqual([]);
  });
});

describe('marking a reminder sent', () => {
  it('marks the game, not a team page', async () => {
    await new PrismaStreamReminderWriter(prisma).markReminderSent('event:g1', NOW);

    expect(db.directStreamEvent.update).toHaveBeenCalledWith({ where: { id: 'g1' }, data: { reminderSentAt: NOW } });
    expect(db.directStream.update).not.toHaveBeenCalled();
  });

  it('still marks a team page the old way', async () => {
    await new PrismaStreamReminderWriter(prisma).markReminderSent('s1', NOW);

    expect(db.directStream.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { reminderSentAt: NOW } });
  });
});

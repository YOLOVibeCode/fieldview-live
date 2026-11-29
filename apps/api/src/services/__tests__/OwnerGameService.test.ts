import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { DirectStream, DirectStreamEvent } from '@prisma/client';

import { NotFoundError } from '../../lib/errors';
import { OwnerGameService } from '../OwnerGameService';

function stream(over: Partial<DirectStream> = {}): DirectStream {
  return {
    id: 'page-1',
    slug: 'stingquinn',
    title: 'Sting WTX Quinn 2009',
    ownerAccountId: 'owner-1',
    streamUrl: null,
    scheduledStartAt: null,
    reminderSentAt: null,
    sendReminders: true,
    reminderMinutes: 5,
    paywallEnabled: false,
    priceInCents: 0,
    paywallMessage: null,
    allowSavePayment: false,
    adminPassword: 'hashed',
    chatEnabled: true,
    scoreboardEnabled: true,
    allowViewerScoreEdit: false,
    allowViewerNameEdit: false,
    allowAnonymousChat: false,
    allowAnonymousScoreEdit: false,
    sport: 'soccer',
    allowViewerReporting: false,
    eventConfirmThreshold: 2,
    allowAnonymousView: true,
    requireEmailVerification: true,
    listed: true,
    scoreboardHomeTeam: 'Sting',
    scoreboardAwayTeam: null,
    scoreboardHomeColor: null,
    scoreboardAwayColor: null,
    welcomeMessage: null,
    status: 'active',
    archivedAt: null,
    deletedAt: null,
    autoPurgeAt: null,
    gameId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  };
}

function game(over: Partial<DirectStreamEvent> = {}): DirectStreamEvent {
  return {
    id: 'game-1',
    directStreamId: 'page-1',
    eventSlug: '20261122-fc-storm',
    title: 'Sting vs FC Storm',
    streamUrl: null,
    streamUrlPinnedAt: null,
    scheduledStartAt: new Date('2026-11-22T16:00:00.000Z'),
    reminderSentAt: null,
    status: 'active',
    chatEnabled: null,
    scoreboardEnabled: true,
    paywallEnabled: null,
    priceInCents: null,
    paywallMessage: null,
    allowAnonymousView: null,
    requireEmailVerification: null,
    listed: null,
    allowViewerScoreEdit: null,
    allowViewerNameEdit: null,
    scoreboardHomeTeam: 'Sting',
    scoreboardAwayTeam: 'FC Storm',
    scoreboardHomeColor: null,
    scoreboardAwayColor: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  };
}

describe('OwnerGameService', () => {
  const streams = { getStream: vi.fn() };
  const events = {
    listEvents: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    archiveEvent: vi.fn(),
  };
  let service: OwnerGameService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new OwnerGameService(streams, events);
  });

  it('creates a game with a dated slug, title, and board names', async () => {
    streams.getStream.mockResolvedValue(stream());
    events.listEvents.mockResolvedValue([]);
    events.createEvent.mockResolvedValue(game());

    const created = await service.create('page-1', 'owner-1', {
      opponent: 'FC Storm',
      startsAt: new Date('2026-11-22T16:00:00.000Z'),
      home: true,
    });

    expect(created.eventSlug).toBe('20261122-fc-storm');
    expect(events.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        directStreamId: 'page-1',
        eventSlug: '20261122-fc-storm',
        title: 'Sting vs FC Storm',
        scoreboardEnabled: true,
        scoreboardHomeTeam: 'Sting',
        scoreboardAwayTeam: 'FC Storm',
      })
    );
  });

  it('appends -2 when the slug is already used', async () => {
    streams.getStream.mockResolvedValue(stream());
    events.listEvents.mockResolvedValue([game()]);
    events.createEvent.mockResolvedValue(game({ eventSlug: '20261122-fc-storm-2' }));

    await service.create('page-1', 'owner-1', {
      opponent: 'FC Storm',
      startsAt: new Date('2026-11-22T16:00:00.000Z'),
      home: true,
    });

    expect(events.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventSlug: '20261122-fc-storm-2' })
    );
  });

  it('puts the opponent first when we are away', async () => {
    streams.getStream.mockResolvedValue(stream());
    events.listEvents.mockResolvedValue([]);
    events.createEvent.mockResolvedValue(game());

    await service.create('page-1', 'owner-1', {
      opponent: 'FC Storm',
      startsAt: new Date('2026-11-22T16:00:00.000Z'),
      home: false,
    });

    expect(events.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'FC Storm vs Sting',
        scoreboardHomeTeam: 'FC Storm',
        scoreboardAwayTeam: 'Sting',
      })
    );
  });

  it('refuses a team page the coach does not own', async () => {
    streams.getStream.mockResolvedValue(null);
    await expect(
      service.create('page-1', 'other-owner', {
        opponent: 'FC Storm',
        startsAt: new Date('2026-11-22T16:00:00.000Z'),
        home: true,
      })
    ).rejects.toThrow(NotFoundError);
    expect(events.createEvent).not.toHaveBeenCalled();
  });

  it('lists active games on an owned page', async () => {
    streams.getStream.mockResolvedValue(stream());
    events.listEvents.mockResolvedValue([game()]);
    const listed = await service.list('page-1', 'owner-1');
    expect(listed).toHaveLength(1);
    expect(events.listEvents).toHaveBeenCalledWith('page-1', { status: 'active' });
  });

  it('archives a game on an owned page', async () => {
    streams.getStream.mockResolvedValue(stream());
    events.listEvents.mockResolvedValue([game()]);
    events.archiveEvent.mockResolvedValue(game({ status: 'archived' }));
    await service.archive('page-1', 'game-1', 'owner-1');
    expect(events.archiveEvent).toHaveBeenCalledWith('game-1');
  });
});

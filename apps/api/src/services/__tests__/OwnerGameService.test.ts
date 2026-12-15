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
    seasonPassEnabled: false,
    seasonPassPriceInCents: null,
    seasonStartsAt: null,
    seasonEndsAt: null,
    seasonLabel: null,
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
    scoreboardHomeAccentColor: null,
    scoreboardAwayAccentColor: null,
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
    scoreboardHomeAccentColor: null,
    scoreboardAwayAccentColor: null,
    scheduledEndAt: null,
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
  describe('schedule details', () => {
    const base = { opponent: 'FC Storm', startsAt: new Date('2026-11-22T16:00:00.000Z'), home: true };

    beforeEach(() => {
      streams.getStream.mockResolvedValue(
        stream({ scoreboardHomeColor: '#003366', scoreboardHomeAccentColor: '#FFCC00' })
      );
      events.listEvents.mockResolvedValue([]);
      events.createEvent.mockResolvedValue(game());
      events.updateEvent.mockResolvedValue(game());
    });

    it('keeps the end time, the stream link and both sides colors', async () => {
      await service.create('page-1', 'owner-1', {
        ...base,
        endsAt: new Date('2026-11-22T18:00:00.000Z'),
        streamUrl: 'https://stream.example.com/a.m3u8',
        homeColor: '#111111',
        homeAccent: '#222222',
        awayColor: '#333333',
        awayAccent: '#444444',
      });

      expect(events.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          scheduledEndAt: new Date('2026-11-22T18:00:00.000Z'),
          streamUrl: 'https://stream.example.com/a.m3u8',
          scoreboardHomeColor: '#111111',
          scoreboardHomeAccentColor: '#222222',
          scoreboardAwayColor: '#333333',
          scoreboardAwayAccentColor: '#444444',
        })
      );
    });

    it("fills our side from the team page's colors when home", async () => {
      await service.create('page-1', 'owner-1', base);

      expect(events.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          scoreboardHomeColor: '#003366',
          scoreboardHomeAccentColor: '#FFCC00',
          scoreboardAwayColor: undefined,
        })
      );
    });

    it("fills our side from the team page's colors when away", async () => {
      await service.create('page-1', 'owner-1', { ...base, home: false });

      expect(events.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          scoreboardAwayColor: '#003366',
          scoreboardAwayAccentColor: '#FFCC00',
          scoreboardHomeColor: undefined,
        })
      );
    });

    it('never overrides a color the coach chose', async () => {
      await service.create('page-1', 'owner-1', { ...base, homeColor: '#abcdef' });

      expect(events.createEvent).toHaveBeenCalledWith(expect.objectContaining({ scoreboardHomeColor: '#abcdef' }));
    });

    it('edits the end time, link and colors without touching what is not sent', async () => {
      events.listEvents.mockResolvedValue([game()]);

      await service.update('page-1', 'game-1', 'owner-1', {
        endsAt: new Date('2026-11-22T18:30:00.000Z'),
        streamUrl: 'https://stream.example.com/b.m3u8',
        awayColor: '#990000',
      });

      const data = events.updateEvent.mock.calls[0][1] as Record<string, unknown>;
      expect(data).toMatchObject({
        scheduledEndAt: new Date('2026-11-22T18:30:00.000Z'),
        streamUrl: 'https://stream.example.com/b.m3u8',
        scoreboardAwayColor: '#990000',
      });
      expect(data).not.toHaveProperty('scoreboardHomeColor');
    });

    it('clears the end time and link when sent as null', async () => {
      events.listEvents.mockResolvedValue([game()]);

      await service.update('page-1', 'game-1', 'owner-1', { endsAt: null, streamUrl: null });

      expect(events.updateEvent.mock.calls[0][1]).toMatchObject({ scheduledEndAt: null, streamUrl: null });
    });

    it('sends the reminder again when the start time moves', async () => {
      events.listEvents.mockResolvedValue([game({ reminderSentAt: new Date('2026-11-22T15:55:00.000Z') })]);

      await service.update('page-1', 'game-1', 'owner-1', { startsAt: new Date('2026-11-23T16:00:00.000Z') });

      expect(events.updateEvent.mock.calls[0][1]).toMatchObject({ reminderSentAt: null });
    });

    it('leaves the reminder alone when the start does not move', async () => {
      events.listEvents.mockResolvedValue([game()]);

      await service.update('page-1', 'game-1', 'owner-1', { opponent: 'Rovers' });

      expect(events.updateEvent.mock.calls[0][1]).not.toHaveProperty('reminderSentAt');
    });
  });

  describe('game prices', () => {
    const ready = { marketplaceSellerKey: 'k', paymentsConnectedAt: new Date() };
    const notReady = { marketplaceSellerKey: null, paymentsConnectedAt: null };
    const start = new Date('2026-11-22T16:00:00.000Z');

    function withOwner(owner: typeof ready | typeof notReady | null) {
      return new OwnerGameService(streams, events, { paymentsOf: vi.fn().mockResolvedValue(owner) });
    }

    it('saves a price on a new game when payments are connected', async () => {
      streams.getStream.mockResolvedValue(stream());
      events.listEvents.mockResolvedValue([]);
      events.createEvent.mockResolvedValue(game());
      await withOwner(ready).create('page-1', 'owner-1', {
        opponent: 'FC Storm', startsAt: start, home: true,
        paywallEnabled: true, priceInCents: 500, paywallMessage: 'Thanks',
      });
      expect(events.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({ paywallEnabled: true, priceInCents: 500, paywallMessage: 'Thanks' })
      );
    });

    it('refuses a paid game while payments are not connected', async () => {
      streams.getStream.mockResolvedValue(stream());
      events.listEvents.mockResolvedValue([]);
      await expect(
        withOwner(notReady).create('page-1', 'owner-1', {
          opponent: 'FC Storm', startsAt: start, home: true, paywallEnabled: true, priceInCents: 500,
        })
      ).rejects.toMatchObject({ code: 'PAYMENTS_NOT_CONNECTED' });
      expect(events.createEvent).not.toHaveBeenCalled();
    });

    it('lets a free game be saved without payments', async () => {
      streams.getStream.mockResolvedValue(stream());
      events.listEvents.mockResolvedValue([]);
      events.createEvent.mockResolvedValue(game());
      await withOwner(notReady).create('page-1', 'owner-1', {
        opponent: 'FC Storm', startsAt: start, home: true, paywallEnabled: false,
      });
      expect(events.createEvent).toHaveBeenCalled();
    });

    it('refuses to make an existing game paid while payments are not connected', async () => {
      streams.getStream.mockResolvedValue(stream());
      events.listEvents.mockResolvedValue([game()]);
      await expect(
        withOwner(notReady).update('page-1', 'game-1', 'owner-1', { paywallEnabled: true, priceInCents: 300 })
      ).rejects.toMatchObject({ code: 'PAYMENTS_NOT_CONNECTED' });
      expect(events.updateEvent).not.toHaveBeenCalled();
    });

    it('can always turn a paid game back to free', async () => {
      streams.getStream.mockResolvedValue(stream());
      events.listEvents.mockResolvedValue([game({ paywallEnabled: true, priceInCents: 500 })]);
      events.updateEvent.mockResolvedValue(game());
      await withOwner(notReady).update('page-1', 'game-1', 'owner-1', { paywallEnabled: false });
      expect(events.updateEvent).toHaveBeenCalledWith(
        'game-1', expect.objectContaining({ paywallEnabled: false })
      );
    });

    it('an edit that does not mention money leaves the price alone', async () => {
      streams.getStream.mockResolvedValue(stream());
      events.listEvents.mockResolvedValue([game({ paywallEnabled: true, priceInCents: 500 })]);
      events.updateEvent.mockResolvedValue(game());
      await withOwner(notReady).update('page-1', 'game-1', 'owner-1', { opponent: 'Other' });
      const sentData = events.updateEvent.mock.calls[0]![1] as Record<string, unknown>;
      expect('paywallEnabled' in sentData).toBe(false);
      expect('priceInCents' in sentData).toBe(false);
    });
  });
});

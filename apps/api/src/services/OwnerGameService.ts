/**
 * Owner games under a team page. Ownership is the team page; saving is DirectStreamEvent.
 */

import type { DirectStream, DirectStreamEvent } from '@prisma/client';

import { NotFoundError } from '../lib/errors';
import {
  buildGameSlug,
  gameScoreboardNames,
  gameTitle,
} from '../lib/game-slug';
import type { DirectStreamEventService } from './DirectStreamEventService';
import type { OwnerDirectStreamService } from './OwnerDirectStreamService';

export interface CreateOwnerGameInput {
  opponent: string;
  startsAt: Date;
  home: boolean;
  timeZone?: string;
}

export interface UpdateOwnerGameInput {
  opponent?: string;
  startsAt?: Date;
  home?: boolean;
  title?: string;
}

function teamName(stream: DirectStream): string {
  return stream.scoreboardHomeTeam || stream.title;
}

export class OwnerGameService {
  constructor(
    private streams: Pick<OwnerDirectStreamService, 'getStream'>,
    private events: Pick<
      DirectStreamEventService,
      'listEvents' | 'createEvent' | 'updateEvent' | 'archiveEvent'
    >
  ) {}

  async list(teamPageId: string, ownerAccountId: string): Promise<DirectStreamEvent[]> {
    await this.requireOwnedPage(teamPageId, ownerAccountId);
    return this.events.listEvents(teamPageId, { status: 'active' });
  }

  async create(
    teamPageId: string,
    ownerAccountId: string,
    input: CreateOwnerGameInput
  ): Promise<DirectStreamEvent> {
    const stream = await this.requireOwnedPage(teamPageId, ownerAccountId);
    const existing = await this.events.listEvents(teamPageId, { status: 'all' });
    const eventSlug = buildGameSlug(
      input.startsAt,
      input.opponent,
      existing.map((e) => e.eventSlug),
      input.timeZone
    );
    const name = teamName(stream);
    const names = gameScoreboardNames(name, input.opponent, input.home);
    return this.events.createEvent({
      directStreamId: stream.id,
      eventSlug,
      title: gameTitle(name, input.opponent, input.home),
      scheduledStartAt: input.startsAt,
      scoreboardEnabled: true,
      scoreboardHomeTeam: names.scoreboardHomeTeam,
      scoreboardAwayTeam: names.scoreboardAwayTeam,
    });
  }

  async update(
    teamPageId: string,
    gameId: string,
    ownerAccountId: string,
    input: UpdateOwnerGameInput
  ): Promise<DirectStreamEvent> {
    const stream = await this.requireOwnedPage(teamPageId, ownerAccountId);
    const games = await this.events.listEvents(teamPageId, { status: 'all' });
    const game = games.find((g) => g.id === gameId);
    if (!game) {
      throw new NotFoundError('Game not found');
    }

    const opponent =
      input.opponent ??
      (game.scoreboardAwayTeam === teamName(stream)
        ? game.scoreboardHomeTeam
        : game.scoreboardAwayTeam) ??
      'Opponent';
    const home =
      input.home ??
      (game.scoreboardHomeTeam === teamName(stream) || !game.scoreboardHomeTeam);
    const name = teamName(stream);
    const names = gameScoreboardNames(name, opponent, home);

    return this.events.updateEvent(gameId, {
      title: input.title ?? gameTitle(name, opponent, home),
      scheduledStartAt: input.startsAt,
      scoreboardHomeTeam: names.scoreboardHomeTeam,
      scoreboardAwayTeam: names.scoreboardAwayTeam,
    });
  }

  async archive(
    teamPageId: string,
    gameId: string,
    ownerAccountId: string
  ): Promise<DirectStreamEvent> {
    await this.requireOwnedPage(teamPageId, ownerAccountId);
    const games = await this.events.listEvents(teamPageId, { status: 'all' });
    if (!games.some((g) => g.id === gameId)) {
      throw new NotFoundError('Game not found');
    }
    return this.events.archiveEvent(gameId);
  }

  private async requireOwnedPage(
    teamPageId: string,
    ownerAccountId: string
  ): Promise<DirectStream> {
    const stream = await this.streams.getStream(teamPageId, ownerAccountId);
    if (!stream) {
      throw new NotFoundError('Team page not found');
    }
    return stream;
  }
}

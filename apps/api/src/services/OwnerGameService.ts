/**
 * Owner games under a team page. Ownership is the team page; saving is DirectStreamEvent.
 */

import type { DirectStream, DirectStreamEvent } from '@prisma/client';

import { NotFoundError } from '../lib/errors';
import {
  assertPaymentsReadyForPaywall,
  type OwnerPaymentsReadinessInput,
} from '../lib/payments-readiness';
import {
  buildGameSlug,
  gameScoreboardNames,
  gameTitle,
} from '../lib/game-slug';
import type { DirectStreamEventService } from './DirectStreamEventService';
import type { OwnerDirectStreamService } from './OwnerDirectStreamService';

/** Colors for the two sides of the scoreboard (home and away, not "us" and "them"). */
export interface OwnerGameDetails {
  endsAt?: Date | null;
  streamUrl?: string | null;
  homeColor?: string | null;
  homeAccent?: string | null;
  awayColor?: string | null;
  awayAccent?: string | null;
  /** Money fields. The route keeps Managers from sending them. */
  paywallEnabled?: boolean | null;
  priceInCents?: number | null;
  paywallMessage?: string | null;
}

export interface CreateOwnerGameInput extends OwnerGameDetails {
  opponent: string;
  startsAt: Date;
  home: boolean;
  timeZone?: string;
}

export interface UpdateOwnerGameInput extends OwnerGameDetails {
  opponent?: string;
  startsAt?: Date;
  home?: boolean;
  title?: string;
}

/** Only the keys that were sent, so an edit never wipes what it did not mention. */
function sent<T extends Record<string, unknown>>(values: T): Partial<T> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) as Partial<T>;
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
    >,
    private payments?: {
      paymentsOf(ownerAccountId: string): Promise<OwnerPaymentsReadinessInput | null>;
    }
  ) {}

  /** A game that charges needs the owner's payouts connected. Turning a game free is always fine. */
  private async assertCanCharge(
    ownerAccountId: string,
    next: { paywallEnabled?: boolean | null; priceInCents?: number | null },
    before?: { paywallEnabled: boolean | null; priceInCents: number | null }
  ): Promise<void> {
    if (!this.payments) return;
    const touched = next.paywallEnabled !== undefined || next.priceInCents !== undefined;
    if (!touched) return;
    const enabled = next.paywallEnabled ?? before?.paywallEnabled ?? false;
    const price = next.priceInCents ?? before?.priceInCents ?? 0;
    const owner = await this.payments.paymentsOf(ownerAccountId);
    if (!owner) return;
    assertPaymentsReadyForPaywall(owner, enabled, price);
  }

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
    await this.assertCanCharge(ownerAccountId, input);
    const existing = await this.events.listEvents(teamPageId, { status: 'all' });
    const eventSlug = buildGameSlug(
      input.startsAt,
      input.opponent,
      existing.map((e) => e.eventSlug),
      input.timeZone
    );
    const name = teamName(stream);
    const names = gameScoreboardNames(name, input.opponent, input.home);
    // Our side starts from the team page's colors; the coach can change either side.
    const ours = { color: stream.scoreboardHomeColor ?? undefined, accent: stream.scoreboardHomeAccentColor ?? undefined };
    return this.events.createEvent({
      directStreamId: stream.id,
      eventSlug,
      title: gameTitle(name, input.opponent, input.home),
      scheduledStartAt: input.startsAt,
      scheduledEndAt: input.endsAt,
      streamUrl: input.streamUrl,
      scoreboardEnabled: true,
      scoreboardHomeTeam: names.scoreboardHomeTeam,
      scoreboardAwayTeam: names.scoreboardAwayTeam,
      scoreboardHomeColor: input.homeColor ?? (input.home ? ours.color : undefined),
      scoreboardHomeAccentColor: input.homeAccent ?? (input.home ? ours.accent : undefined),
      scoreboardAwayColor: input.awayColor ?? (input.home ? undefined : ours.color),
      scoreboardAwayAccentColor: input.awayAccent ?? (input.home ? undefined : ours.accent),
      ...sent({
        paywallEnabled: input.paywallEnabled,
        priceInCents: input.priceInCents,
        paywallMessage: input.paywallMessage,
      }),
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
    await this.assertCanCharge(ownerAccountId, input, game);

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
      ...sent({
        scheduledEndAt: input.endsAt,
        streamUrl: input.streamUrl,
        scoreboardHomeColor: input.homeColor,
        scoreboardHomeAccentColor: input.homeAccent,
        scoreboardAwayColor: input.awayColor,
        scoreboardAwayAccentColor: input.awayAccent,
        paywallEnabled: input.paywallEnabled,
        priceInCents: input.priceInCents,
        paywallMessage: input.paywallMessage,
        // A new start time means the reminder has to go out again.
        reminderSentAt: input.startsAt ? null : undefined,
      }),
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

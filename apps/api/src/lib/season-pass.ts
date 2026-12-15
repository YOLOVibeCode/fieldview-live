/**
 * The season pass: one purchase that opens every game of a team page until the season ends,
 * specially priced games included. Owners set it on the team page; it is sold on the team page
 * and on every game's paywall.
 *
 * Game tickets the buyer already paid for this season's games count toward its price, but the
 * pass never costs less than the store's $1 minimum.
 *
 * A pass is a team-wide purchase (no game) with `seasonPass` set, so the usual access check
 * opens every game with it until its entitlement's `validTo`: the end of the season plus 2 hours.
 */

import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';

import { BadRequestError } from './errors';

export const SEASON_PASS_MIN_CENTS = 100;
export const SEASON_PASS_MAX_CENTS = 1_000_000;
const SEASON_PASS_GRACE_MS = 2 * 60 * 60 * 1000;

export interface SeasonPassFields {
  seasonPassEnabled: boolean;
  seasonPassPriceInCents: number | null;
  seasonStartsAt: Date | null;
  seasonEndsAt: Date | null;
  seasonLabel: string | null;
}

/** What a viewer is offered. Dates are ISO strings. */
export interface SeasonPassOffer {
  priceInCents: number;
  startsAt: string | null;
  endsAt: string;
  label: string | null;
}

/** What a team page sells as a season pass right now, or null. */
export function seasonPassOffer(stream: SeasonPassFields, now = new Date()): SeasonPassOffer | null {
  const price = stream.seasonPassPriceInCents ?? 0;
  if (!stream.seasonPassEnabled || !stream.seasonEndsAt || price < SEASON_PASS_MIN_CENTS) return null;
  if (stream.seasonEndsAt.getTime() <= now.getTime()) return null;
  return {
    priceInCents: price,
    startsAt: stream.seasonStartsAt ? stream.seasonStartsAt.toISOString() : null,
    endsAt: stream.seasonEndsAt.toISOString(),
    label: stream.seasonLabel,
  };
}

/** When a pass bought for a season ending at `endsAt` stops working. */
export function seasonPassAccessUntil(endsAt: Date): Date {
  return new Date(endsAt.getTime() + SEASON_PASS_GRACE_MS);
}

/** The pass price less the buyer's credit, but never under the $1 minimum. */
export function seasonPassChargeCents(priceInCents: number, creditCents: number): number {
  return Math.max(priceInCents - Math.max(creditCents, 0), SEASON_PASS_MIN_CENTS);
}

type Db = Pick<PrismaClient, 'viewerIdentity' | 'purchase' | 'entitlement' | 'directStream'>;

/** Checkout stores the email as typed, so match it without regard to case. */
async function viewerIdsForEmail(db: Pick<Db, 'viewerIdentity'>, email: string): Promise<string[]> {
  const viewers = await db.viewerIdentity.findMany({
    where: { email: { equals: email.trim(), mode: 'insensitive' } },
    select: { id: true },
  });
  return viewers.map((v) => v.id);
}

/** What this email already paid for game tickets to this season's games on this team page. */
export async function seasonCreditCents(
  db: Pick<Db, 'viewerIdentity' | 'purchase'>,
  input: { directStreamId: string; email: string; startsAt: Date | null; endsAt: Date },
): Promise<number> {
  const viewerIds = await viewerIdsForEmail(db, input.email);
  if (viewerIds.length === 0) return 0;
  const result = await db.purchase.aggregate({
    where: {
      viewerId: { in: viewerIds },
      directStreamId: input.directStreamId,
      status: 'paid',
      seasonPass: false,
      directStreamEventId: { not: null },
      directStreamEvent: {
        scheduledStartAt: { ...(input.startsAt ? { gte: input.startsAt } : {}), lte: input.endsAt },
      },
    },
    _sum: { amountCents: true },
  });
  return result._sum.amountCents ?? 0;
}

/** The newest active, unexpired season pass this email holds for the team page, if any. */
export async function findActiveSeasonPass(
  db: Pick<Db, 'viewerIdentity' | 'entitlement'>,
  directStreamId: string,
  email: string,
  now = new Date(),
): Promise<{ tokenId: string } | null> {
  const viewerIds = await viewerIdsForEmail(db, email);
  if (viewerIds.length === 0) return null;
  return db.entitlement.findFirst({
    where: {
      status: 'active',
      validTo: { gte: now },
      purchase: { viewerId: { in: viewerIds }, directStreamId, seasonPass: true },
    },
    select: { tokenId: true },
    orderBy: { validFrom: 'desc' },
  });
}

export const SeasonPassSettingsSchema = z.object({
  enabled: z.boolean(),
  priceInCents: z.number().int().min(0).max(SEASON_PASS_MAX_CENTS).nullable().optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  label: z.string().trim().max(80).nullable().optional(),
});

export type SeasonPassSettings = z.infer<typeof SeasonPassSettingsSchema>;

/**
 * Saves an Owner's season pass settings. Turning it on needs a price of at least $1 and an end
 * date in the future. Moving the end later extends the passes already sold; moving it earlier
 * leaves them alone, because those parents paid for the longer season.
 */
export async function saveSeasonPass(
  db: Pick<Db, 'directStream' | 'entitlement'>,
  current: { id: string; seasonEndsAt: Date | null },
  input: SeasonPassSettings,
  now = new Date(),
): Promise<{ stream: SeasonPassFields; extendedPasses: number }> {
  const data: Record<string, unknown> = { seasonPassEnabled: input.enabled };
  if (input.priceInCents !== undefined) data.seasonPassPriceInCents = input.priceInCents;
  if (input.startsAt !== undefined) data.seasonStartsAt = input.startsAt ? new Date(input.startsAt) : null;
  if (input.endsAt !== undefined) data.seasonEndsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (input.label !== undefined) data.seasonLabel = input.label || null;

  if (input.enabled) {
    const price = input.priceInCents ?? 0;
    if (price < SEASON_PASS_MIN_CENTS) {
      throw new BadRequestError('A season pass needs a price of at least $1.');
    }
    const endsAt = data.seasonEndsAt as Date | null | undefined;
    if (!endsAt || endsAt.getTime() <= now.getTime()) {
      throw new BadRequestError('Pick the date the season ends. It must be in the future.');
    }
    const startsAt = data.seasonStartsAt as Date | null | undefined;
    if (startsAt && startsAt.getTime() >= endsAt.getTime()) {
      throw new BadRequestError('The season must start before it ends.');
    }
  }

  const stream = await db.directStream.update({ where: { id: current.id }, data });

  const newEnd = data.seasonEndsAt as Date | null | undefined;
  let extendedPasses = 0;
  if (newEnd && (!current.seasonEndsAt || newEnd.getTime() > current.seasonEndsAt.getTime())) {
    const result = await db.entitlement.updateMany({
      where: { status: 'active', purchase: { directStreamId: current.id, seasonPass: true } },
      data: { validTo: seasonPassAccessUntil(newEnd) },
    });
    extendedPasses = result.count;
  }
  return { stream, extendedPasses };
}

/** The settings as the owner portal shows them. */
export function seasonPassSettingsView(stream: SeasonPassFields) {
  return {
    enabled: stream.seasonPassEnabled,
    priceInCents: stream.seasonPassPriceInCents,
    startsAt: stream.seasonStartsAt ? stream.seasonStartsAt.toISOString() : null,
    endsAt: stream.seasonEndsAt ? stream.seasonEndsAt.toISOString() : null,
    label: stream.seasonLabel,
  };
}

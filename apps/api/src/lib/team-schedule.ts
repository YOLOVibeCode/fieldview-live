/**
 * The public schedule of a team page: what is on now, what is coming, and the past, newest first.
 *
 * It tells a parent what is on and what it costs. It never returns a stream link, only whether
 * the game has one; the link comes from the game page, after the paywall.
 */

import type { Prisma, PrismaClient } from '@prisma/client';

import { BadRequestError, NotFoundError } from './errors';
import { gameState, gameWhere, type GameSection, type GameState } from './game-window';
import { getOwnerPaymentsReadiness } from './payments-readiness';
import { seasonPassOffer, type SeasonPassOffer } from './season-pass';

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 50;

export interface ScheduleGame {
  slug: string;
  title: string;
  /** Where the game page lives, for a link. */
  path: string;
  startsAt: string | null;
  endsAt: string | null;
  state: GameState;
  hasStream: boolean;
  homeTeam: string | null;
  awayTeam: string | null;
  homeColor: string | null;
  homeAccent: string | null;
  awayColor: string | null;
  awayAccent: string | null;
  score: { home: number; away: number } | null;
  paid: boolean;
  priceInCents: number;
}

export interface SchedulePage {
  games: ScheduleGame[];
  nextCursor: string | null;
  /** The team page's season pass, while the coach can take payments. */
  seasonPass: SeasonPassOffer | null;
}

interface Cursor {
  t: string;
  id: string;
}

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString('base64url');
}

export function decodeCursor(raw: string): Cursor {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<Cursor>;
    if (typeof parsed.t === 'string' && typeof parsed.id === 'string' && !Number.isNaN(Date.parse(parsed.t))) {
      return { t: parsed.t, id: parsed.id };
    }
  } catch {
    // fall through
  }
  throw new BadRequestError('That cursor is not valid');
}

type Db = Pick<PrismaClient, 'directStream' | 'directStreamEvent' | 'gameScoreboard'>;

export interface ListOptions {
  section: GameSection;
  cursor?: string;
  limit?: number;
  now?: Date;
}

export async function listTeamGames(db: Db, parentSlug: string, opts: ListOptions): Promise<SchedulePage> {
  const now = opts.now ?? new Date();
  const page = await db.directStream.findUnique({
    where: { slug: parentSlug },
    select: {
      id: true,
      slug: true,
      status: true,
      paywallEnabled: true,
      priceInCents: true,
      streamUrl: true,
      seasonPassEnabled: true,
      seasonPassPriceInCents: true,
      seasonStartsAt: true,
      seasonEndsAt: true,
      seasonLabel: true,
      ownerAccount: { select: { marketplaceSellerKey: true, paymentsConnectedAt: true } },
      scoreboardHomeColor: true,
      scoreboardAwayColor: true,
      scoreboardHomeAccentColor: true,
      scoreboardAwayAccentColor: true,
    },
  });
  if (!page || page.status !== 'active') {
    throw new NotFoundError('Team page not found');
  }

  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? DEFAULT_PAGE_SIZE) || DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
  const newestFirst = opts.section === 'past';
  const direction = newestFirst ? 'desc' : 'asc';

  const and: Prisma.DirectStreamEventWhereInput[] = [
    { directStreamId: page.id },
    { status: 'active' },
    { OR: [{ listed: null }, { listed: { not: false } }] },
    { scheduledStartAt: { not: null } },
    gameWhere(opts.section, now),
  ];
  if (opts.cursor) {
    const c = decodeCursor(opts.cursor);
    const t = new Date(c.t);
    const cmp = newestFirst ? 'lt' : 'gt';
    and.push({
      OR: [{ scheduledStartAt: { [cmp]: t } }, { scheduledStartAt: t, id: { [cmp]: c.id } }],
    });
  }

  const rows = await db.directStreamEvent.findMany({
    where: { AND: and },
    orderBy: [{ scheduledStartAt: direction }, { id: direction }],
    take: limit + 1,
  });

  const more = rows.length > limit;
  const shown = more ? rows.slice(0, limit) : rows;

  const boards = shown.length
    ? await db.gameScoreboard.findMany({
        where: { directStreamEventId: { in: shown.map((r) => r.id) } },
        select: { directStreamEventId: true, homeScore: true, awayScore: true },
      })
    : [];
  const scoreOf = new Map(boards.map((b) => [b.directStreamEventId, { home: b.homeScore, away: b.awayScore }]));

  const games = shown.map((e): ScheduleGame => {
    const paid = e.paywallEnabled ?? page.paywallEnabled;
    // A game page with no link of its own plays the team page's stream.
    const hasStream = Boolean(e.streamUrl || page.streamUrl);
    return {
      slug: e.eventSlug,
      title: e.title,
      path: `/direct/${page.slug}/${e.eventSlug}`,
      startsAt: e.scheduledStartAt ? e.scheduledStartAt.toISOString() : null,
      endsAt: e.scheduledEndAt ? e.scheduledEndAt.toISOString() : null,
      state: gameState(e, hasStream, now),
      hasStream,
      homeTeam: e.scoreboardHomeTeam,
      awayTeam: e.scoreboardAwayTeam,
      homeColor: e.scoreboardHomeColor ?? page.scoreboardHomeColor,
      homeAccent: e.scoreboardHomeAccentColor ?? page.scoreboardHomeAccentColor,
      awayColor: e.scoreboardAwayColor ?? page.scoreboardAwayColor,
      awayAccent: e.scoreboardAwayAccentColor ?? page.scoreboardAwayAccentColor,
      score: scoreOf.get(e.id) ?? null,
      paid,
      priceInCents: paid ? (e.priceInCents ?? page.priceInCents) : 0,
    };
  });

  const ownerReady = page.ownerAccount ? getOwnerPaymentsReadiness(page.ownerAccount).ready : false;

  const last = shown[shown.length - 1];
  return {
    games,
    seasonPass: ownerReady ? seasonPassOffer(page, now) : null,
    nextCursor:
      more && last?.scheduledStartAt
        ? encodeCursor({ t: last.scheduledStartAt.toISOString(), id: last.id })
        : null,
  };
}

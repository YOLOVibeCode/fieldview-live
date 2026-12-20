/**
 * One scoreboard per game. A parent slug uses the parent board.
 * A parent/event slug uses that event's board, created on first read.
 */

import { seedClockSeconds, sportRegistry } from '@fieldview/data-model';
import type { DirectStream, DirectStreamEvent, GameScoreboard } from '@prisma/client';
import { parseDirectKey } from './direct-slug';
import { NotFoundError } from './errors';
import { prisma } from './prisma';

export interface ScopedScoreboard {
  scopeKey: string;
  parentSlug: string;
  stream: DirectStream & { scoreboard: GameScoreboard };
  scoreboard: GameScoreboard;
  /** The event, when the slug is parent/event. */
  event: DirectStreamEvent | null;
}

export async function getOrCreateScopedScoreboard(rawSlug: string): Promise<ScopedScoreboard> {
  const parsed = parseDirectKey(rawSlug);
  const stream = await prisma.directStream.findUnique({ where: { slug: parsed.parentSlug } });
  if (!stream) throw new NotFoundError('Stream not found');

  let event: DirectStreamEvent | null = null;
  if (parsed.eventSlug) {
    event = await prisma.directStreamEvent.findUnique({
      where: {
        directStreamId_eventSlug: { directStreamId: stream.id, eventSlug: parsed.eventSlug },
      },
    });
    if (!event) throw new NotFoundError('Event not found');
  }

  const scoreboard = await findOrCreateBoard(stream, event);
  return {
    scopeKey: event ? `${parsed.parentSlug}/${event.eventSlug}` : parsed.parentSlug,
    parentSlug: parsed.parentSlug,
    stream: { ...stream, scoreboard },
    scoreboard,
    event,
  };
}

async function findOrCreateBoard(stream: DirectStream, event: DirectStreamEvent | null): Promise<GameScoreboard> {
  const where = event
    ? { directStreamEventId: event.id }
    : { directStreamId: stream.id, directStreamEventId: null };
  const existing = await prisma.gameScoreboard.findFirst({ where });
  if (existing) return existing;

  let seedSeconds = 0;
  try {
    seedSeconds = seedClockSeconds(sportRegistry.getSport(stream.sport));
  } catch { /* soccer-style 0 */ }

  try {
    return await prisma.gameScoreboard.create({
      data: {
        directStreamId: stream.id,
        directStreamEventId: event?.id ?? null,
        homeTeamName: event?.scoreboardHomeTeam ?? stream.scoreboardHomeTeam ?? 'Home',
        awayTeamName: event?.scoreboardAwayTeam ?? stream.scoreboardAwayTeam ?? 'Away',
        homeJerseyColor: event?.scoreboardHomeColor ?? stream.scoreboardHomeColor ?? '#003366',
        awayJerseyColor: event?.scoreboardAwayColor ?? stream.scoreboardAwayColor ?? '#CC0000',
        homeHighlightColor: event?.scoreboardHomeAccentColor ?? stream.scoreboardHomeAccentColor ?? null,
        awayHighlightColor: event?.scoreboardAwayAccentColor ?? stream.scoreboardAwayAccentColor ?? null,
        homeScore: 0,
        awayScore: 0,
        clockMode: 'stopped',
        clockSeconds: seedSeconds,
        isVisible: true,
        position: 'top',
      },
    });
  } catch (error) {
    // A page opens with several scoreboard requests at once. When two of them find no
    // board, the second create hits the one-board-per-game rule: use the board the first made.
    if ((error as { code?: string }).code === 'P2002') {
      const made = await prisma.gameScoreboard.findFirst({ where });
      if (made) return made;
    }
    throw error;
  }
}

/**
 * What a team page (DirectStream) purchase is for: one game, or the whole team
 * page for a team-wide ticket. Gives the title shown on the receipt, checkout and
 * purchase lists, and the page its watch link opens.
 */

import { prisma } from './prisma';

export interface DirectPurchaseItem {
  /** The game's title, or the team page's for a team-wide ticket. */
  title: string;
  /** `parent` or `parent/game`: the page the ticket opens. */
  pageKey: string;
}

type StreamRef = { slug: string; title: string; seasonLabel?: string | null };
type GameRef = { eventSlug: string; title: string };

/** A season pass opens the whole team page; a ticket opens its game, or the team page. */
export function directPurchaseItem(stream: StreamRef, game?: GameRef | null, seasonPass = false): DirectPurchaseItem {
  if (seasonPass) {
    const label = stream.seasonLabel ? ` (${stream.seasonLabel})` : '';
    return { title: `${stream.title} season pass${label}`, pageKey: stream.slug };
  }
  return game
    ? { title: game.title || stream.title, pageKey: `${stream.slug}/${game.eventSlug}` }
    : { title: stream.title, pageKey: stream.slug };
}

/** The game or team page a purchase opens, or null for a purchase not made on a team page. */
export async function loadDirectPurchaseItem(purchase: {
  directStreamId?: string | null;
  directStreamEventId?: string | null;
  seasonPass?: boolean | null;
}): Promise<DirectPurchaseItem | null> {
  if (purchase.directStreamEventId && !purchase.seasonPass) {
    const game = await prisma.directStreamEvent.findUnique({
      where: { id: purchase.directStreamEventId },
      select: { eventSlug: true, title: true, directStream: { select: { slug: true, title: true } } },
    });
    if (game) return directPurchaseItem(game.directStream, game);
  }
  if (purchase.directStreamId) {
    const stream = await prisma.directStream.findUnique({
      where: { id: purchase.directStreamId },
      select: { slug: true, title: true, seasonLabel: true },
    });
    if (stream?.slug) return directPurchaseItem(stream, null, Boolean(purchase.seasonPass));
  }
  return null;
}

/** One row of a viewer's purchase history: what it was for and where to watch it. */
export function viewerPurchaseItem(p: {
  directStream?: StreamRef | null;
  directStreamEvent?: GameRef | null;
  seasonPass?: boolean | null;
  game?: { id: string; title: string } | null;
  channel?: { displayName: string } | null;
}): { streamTitle: string; streamSlug: string | null; streamLink: string | null } {
  if (p.directStream) {
    const item = directPurchaseItem(p.directStream, p.directStreamEvent, Boolean(p.seasonPass));
    return { streamTitle: item.title, streamSlug: p.directStream.slug, streamLink: `/direct/${item.pageKey}` };
  }
  return {
    streamTitle: p.game?.title ?? p.channel?.displayName ?? 'Unknown',
    streamSlug: null,
    streamLink: p.game?.id ? `/game/${p.game.id}` : null,
  };
}

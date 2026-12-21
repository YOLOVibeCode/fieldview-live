/**
 * What a team or game link shows when it is pasted into a text, a chat or a post:
 * the title, a line about the game, and a picture with the two teams.
 *
 * Pure: the page fetches the game and passes it in, so this unit-tests without a network.
 */

import { SITE_NAME } from './seo';

/** Game times in a preview are shown in this zone, with its label (e.g. "3:00 PM CST"). */
export const PREVIEW_TIME_ZONE = 'America/Chicago';

/** The fields of a page's bootstrap that a preview uses. */
export interface PreviewSource {
  title?: string | null;
  scoreboardHomeTeam?: string | null;
  scoreboardAwayTeam?: string | null;
  scoreboardHomeColor?: string | null;
  scoreboardAwayColor?: string | null;
  scheduledStartAt?: string | null;
  paywallEnabled?: boolean | null;
  priceInCents?: number | null;
}

export interface LinkPreview {
  title: string;
  description: string;
  /** Shown to screen readers on the preview picture. */
  imageAlt: string;
}

const FALLBACK_TITLE = `Live game on ${SITE_NAME}`;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function clean(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

/** "Mon, Dec 21 at 3:00 PM CST", or null when the time is missing or unreadable. */
export function formatPreviewTime(iso: string | null | undefined, timeZone = PREVIEW_TIME_ZONE): string | null {
  if (!iso) return null;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(when);
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(when);
  return `${day} at ${time}`;
}

/** "TCHS vs North Crowley" when both teams are known. */
export function matchup(source: PreviewSource): string | null {
  const home = clean(source.scoreboardHomeTeam);
  const away = clean(source.scoreboardAwayTeam);
  return home && away ? `${home} vs ${away}` : null;
}

function priceLine(source: PreviewSource): string {
  const cents = source.priceInCents ?? 0;
  if (source.paywallEnabled && cents > 0) return `$${(cents / 100).toFixed(2)} to watch on ${SITE_NAME}`;
  return `Free to watch live on ${SITE_NAME}`;
}

/** The preview of a game page (or a team page, which has no start time or teams). */
export function buildLinkPreview(source: PreviewSource | null): LinkPreview {
  if (!source) {
    return { title: FALLBACK_TITLE, description: `Watch live on ${SITE_NAME}.`, imageAlt: FALLBACK_TITLE };
  }
  const title = clean(source.title) || FALLBACK_TITLE;
  const parts = [formatPreviewTime(source.scheduledStartAt), matchup(source), priceLine(source)].filter(
    (part): part is string => Boolean(part)
  );
  return { title, description: `${parts.join(' · ')}.`, imageAlt: matchup(source) ?? title };
}

/**
 * What a page's preview may use. A team page (slug without a game) keeps only its title and
 * price: its scoreboard and start time are left over from past games and would mislead.
 */
export function previewSourceFor(slug: string, source: PreviewSource | null): PreviewSource | null {
  if (!source || slug.includes('/')) return source;
  return { title: source.title, paywallEnabled: source.paywallEnabled, priceInCents: source.priceInCents };
}

/** A team color safe to draw, or the fallback. */
export function safeColor(color: string | null | undefined, fallback: string): string {
  return color && HEX_COLOR.test(color) ? color : fallback;
}

/** Page slug ("tchs" or "tchs/soccer-20261221-varsity"), or null if it is not one. */
export function previewSlug(raw: string | null | undefined): string | null {
  const slug = (raw ?? '').toLowerCase();
  return /^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(slug) ? slug : null;
}

/** Where the preview picture of a page is served. */
export function previewImagePath(slug: string): string {
  return `/api/og/game?slug=${encodeURIComponent(slug)}`;
}

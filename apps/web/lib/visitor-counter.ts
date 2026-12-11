/**
 * Visitor counter (Umami, self-hosted by Noctusoft at pulse.noctusoft.com).
 *
 * It counts visits to the public marketing pages only, and only on the
 * production domains: the tracker itself ignores any other host (UAT, dev,
 * previews, localhost) because of `data-domains`.
 *
 * Team watch and stream pages show children's games, so they are never
 * counted. The tag is not rendered there, and because the tracker follows
 * in-app navigation, `beforeSend` also drops any page view or event whose page
 * is not on the counted list (for example a parent who opens the home page and
 * then follows a link to a team page).
 */
import { CRAWL_EXCEPTIONS, SITEMAP_PATHS } from './seo';

export const COUNTER_SCRIPT_SRC = 'https://pulse.noctusoft.com/p';
export const COUNTER_WEBSITE_ID = '81844b34-3ac3-4571-a89c-b436e835c016';
export const COUNTER_DOMAINS = 'fieldview.live,www.fieldview.live';
/** Name of the window function the tracker calls before every send. */
export const COUNTER_BEFORE_SEND = 'fieldviewCounterBeforeSend';

/** Public marketing pages that are counted: the sitemap pages plus coach sign-up. */
export const COUNTED_PATHS: readonly string[] = [...SITEMAP_PATHS, ...CRAWL_EXCEPTIONS];

function normalize(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] || '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/** True only for the public marketing pages. Everything else (team pages, sign-in, admin) is not counted. */
export function isCountedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return COUNTED_PATHS.includes(normalize(pathname));
}

type CounterPayload = { url?: string } & Record<string, unknown>;

/** Passed to the tracker as `data-before-send`: drops anything sent from a page that is not counted. */
export function counterBeforeSend(_type: string, payload: CounterPayload): CounterPayload | false {
  const raw = payload?.url;
  if (typeof raw !== 'string') return false;
  let pathname: string;
  try {
    pathname = new URL(raw, 'https://fieldview.live').pathname;
  } catch {
    return false;
  }
  return isCountedPath(pathname) ? payload : false;
}

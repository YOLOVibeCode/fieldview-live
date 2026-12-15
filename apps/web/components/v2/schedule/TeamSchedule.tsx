/**
 * A team's schedule. Games that are on now come first, then what is next, grouped by day, and the
 * past only when a parent asks for it.
 *
 * Under the team page's video (variant "embedded"): with one game on, parents go straight to it;
 * with several they pick. On the schedule page (variant "page") nothing moves them: they came to
 * see the schedule, and the page has no video.
 */

'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { PaywallModal } from '@/components/PaywallModal';
import { seasonEndLabel, type SeasonPassOffer } from '@/lib/season-pass';

import { teamSchedulePath, useReportScheduleSlot } from './ScheduleSlot';
import { useTeamSchedule, type ScheduleGame } from './useTeamSchedule';

function usd(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Today", "Tomorrow", "Yesterday", or "Thu, Dec 18" (with the year when it is not this year). */
export function dayLabel(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'Date to be announced';
  const d = new Date(iso);
  const days = Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return d.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

function timeLabel(iso: string | null): string {
  return iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'TBA';
}

/** "Soccer · JV2 vs Arlington Lamar" reads better as the matchup first, the team and sport under it. */
export function splitTitle(title: string): { matchup: string; context: string | null } {
  const at = title.indexOf(' - ');
  if (at <= 0) return { matchup: title, context: null };
  return { matchup: title.slice(at + 3), context: title.slice(0, at) };
}

/** Games in order, cut into runs that share a day. */
function byDay(games: ScheduleGame[], now: Date): Array<{ label: string; games: ScheduleGame[] }> {
  const groups: Array<{ label: string; games: ScheduleGame[] }> = [];
  for (const g of games) {
    const label = dayLabel(g.startsAt, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.games.push(g);
    else groups.push({ label, games: [g] });
  }
  return groups;
}

function startsIn(iso: string | null, now: Date): string | null {
  if (!iso) return null;
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return null;
  if (minutes < 60) return `Starts in ${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `Starts in ${h} h${m ? ` ${m} min` : ''}`;
  }
  return null;
}

/** Re-renders every minute so "Starts in" and "Today" stay true while the page is open. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Swatch({ side, slug, color, accent }: { side: 'home' | 'away'; slug: string; color: string | null; accent: string | null }) {
  return (
    <span
      data-testid={`swatch-${side}-${slug}`}
      className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 ring-1 ring-black/40"
      style={{ backgroundColor: color ?? '#9ca3af', borderColor: accent ?? color ?? '#9ca3af' }}
      aria-hidden="true"
    />
  );
}

function GameCard({ game, highlight, now }: { game: ScheduleGame; highlight?: boolean; now: Date }) {
  const { matchup, context } = splitTitle(game.title);
  const isLive = game.state === 'live';
  const isSoon = game.state === 'starting_soon';
  const isPast = game.state === 'past';
  // A score means something once a game has started; before that it is always 0 – 0.
  const showScore = game.score !== null && (isLive || isPast);
  const countdown = highlight ? startsIn(game.startsAt, now) : null;

  return (
    <li data-testid={highlight ? 'card-next-game' : `card-game-${game.slug}`}>
      <a
        href={game.path}
        data-testid={`link-watch-${game.slug}`}
        aria-label={`${isLive ? 'Watch' : 'Open'} ${game.title}`}
        className={[
          'flex items-center gap-3 rounded-xl border p-3 transition-colors',
          'bg-white/[0.04] active:bg-white/10 hover:bg-white/[0.07]',
          isLive ? 'border-red-500/60' : highlight ? 'border-primary/70 ring-1 ring-primary/40' : 'border-white/10',
        ].join(' ')}
      >
        <div className="w-[4.25rem] shrink-0 text-center">
          {isLive ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden="true" />
              Live
            </span>
          ) : isPast ? (
            <span className="text-xs font-semibold uppercase tracking-wide text-white/50">Final</span>
          ) : (
            <span className="text-sm font-semibold tabular-nums text-white">{timeLabel(game.startsAt)}</span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1.5">
            <span className="mt-[3px] flex shrink-0 gap-1">
              <Swatch side="home" slug={game.slug} color={game.homeColor} accent={game.homeAccent} />
              <Swatch side="away" slug={game.slug} color={game.awayColor} accent={game.awayAccent} />
            </span>
            <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-white">{matchup}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-white/55">
            {context && <span className="truncate">{context}</span>}
            {context && <span aria-hidden="true">·</span>}
            <span className={game.paid ? 'font-medium text-amber-300' : ''}>{game.paid ? usd(game.priceInCents) : 'Free'}</span>
            {isSoon && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-amber-300">Starting soon</span>
              </>
            )}
          </div>
          {countdown && <p className="mt-1 text-xs font-medium text-primary">{countdown}</p>}
        </div>

        <div className="shrink-0 text-right">
          {showScore && (
            <span className="block text-base font-bold tabular-nums text-white">
              {game.score!.home} – {game.score!.away}
            </span>
          )}
          {isLive ? (
            <span className="mt-0.5 inline-block rounded-full bg-red-600 px-3 py-1 text-xs font-semibold text-white">Watch</span>
          ) : (
            !showScore && (
              <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5 text-white/40" fill="currentColor">
                <path d="M7.3 4.3a1 1 0 0 1 1.4 0l5 5a1 1 0 0 1 0 1.4l-5 5a1 1 0 0 1-1.4-1.4L11.6 10 7.3 5.7a1 1 0 0 1 0-1.4Z" />
              </svg>
            )
          )}
        </div>
      </a>
    </li>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-white/50">{children}</h2>;
}

/** Games grouped under day headings, inside one list container. */
function DayGroups({ games, now, testId }: { games: ScheduleGame[]; now: Date; testId?: string }) {
  return (
    <div className="space-y-4" data-testid={testId}>
      {byDay(games, now).map((group) => (
        <div key={group.label}>
          <h3 className="mb-1.5 px-1 text-sm font-semibold text-white/80">{group.label}</h3>
          <ul className="space-y-2">
            {group.games.map((g) => (
              <GameCard key={g.slug} game={g} now={now} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The team page's season pass: one purchase for every game until the season ends. */
function SeasonPassCard({ parentSlug, offer }: { parentSlug: string; offer: SeasonPassOffer }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      data-testid="card-season-pass"
      className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-400/[0.06] p-3"
    >
      <span className="text-sm text-white">
        <strong>Season pass{offer.label ? ` (${offer.label})` : ''}</strong>
        <span className="block text-xs text-white/60">
          {usd(offer.priceInCents)} · every game through {seasonEndLabel(offer.endsAt)}
        </span>
      </span>
      <button
        type="button"
        data-testid="btn-buy-season-pass"
        onClick={() => setOpen(true)}
        className="min-h-[44px] shrink-0 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-black"
      >
        Buy
      </button>
      <PaywallModal
        slug={parentSlug}
        isOpen={open}
        onClose={() => setOpen(false)}
        onSuccess={() => setOpen(false)}
        priceInCents={0}
        seasonPass={offer}
        seasonOnly
      />
    </div>
  );
}

export interface TeamScheduleProps {
  parentSlug: string;
  /** "embedded" sits under the team page's video; "page" is the schedule page, with no video. */
  variant?: 'embedded' | 'page';
  /** Shown on the schedule page when the team has no games at all. */
  emptyState?: ReactNode;
}

export function TeamSchedule({ parentSlug, variant = 'embedded', emptyState = null }: TeamScheduleProps) {
  const schedule = useTeamSchedule(parentSlug);
  const router = useRouter();
  const now = useNow();
  const isPage = variant === 'page';
  const wantsAll = Boolean(useSearchParams()?.get('all'));
  const sentinel = useRef<HTMLLIElement | null>(null);
  const { loaded, live, upcoming, past, hasPast, pastOpen, pastHasMore, loadingPast, loadMorePast, seasonPass } =
    schedule;

  // Under the video, one game on and watchable: take the parent straight to it.
  const onlyLive = live.length === 1 && live[0]!.state === 'live' ? live[0]! : null;
  useEffect(() => {
    if (!isPage && loaded && onlyLive && !wantsAll) router.replace(onlyLive.path);
  }, [isPage, loaded, onlyLive, wantsAll, router]);

  // Past games load as the parent scrolls, where the browser can tell us.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !pastOpen || !pastHasMore || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMorePast();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pastOpen, pastHasMore, loadMorePast, past.length]);

  const visible = loaded && (live.length > 0 || upcoming.length > 0 || hasPast || Boolean(seasonPass));
  // On a phone the team page's Schedule tab opens the schedule page.
  useReportScheduleSlot(visible ? teamSchedulePath(parentSlug) : null);

  if (!visible) return loaded ? <>{emptyState}</> : null;

  const [next, ...rest] = upcoming;
  const nextIsHighlighted = live.length === 0 && next !== undefined;
  const later = nextIsHighlighted ? rest : upcoming;

  return (
    <section
      data-testid={`schedule-${parentSlug}`}
      className={`mx-auto w-full max-w-2xl space-y-6 ${isPage ? 'px-4 pb-10 pt-4' : 'p-4'}`}
    >
      {!isPage && (
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg font-semibold text-white">Schedule</h2>
          <a href={teamSchedulePath(parentSlug)} data-testid="link-full-schedule" className="text-sm font-medium text-primary">
            Full schedule
          </a>
        </div>
      )}

      {seasonPass && <SeasonPassCard parentSlug={parentSlug} offer={seasonPass} />}

      {live.length > 0 && (
        <div data-testid="section-live">
          <SectionTitle>{live.length > 1 ? 'On now: pick a game' : 'On now'}</SectionTitle>
          <ul className="space-y-2">
            {live.map((g) => (
              <GameCard key={g.slug} game={g} now={now} />
            ))}
          </ul>
        </div>
      )}

      {nextIsHighlighted && (
        <div>
          <SectionTitle>Next game · {dayLabel(next.startsAt, now)}</SectionTitle>
          <ul>
            <GameCard game={next} highlight now={now} />
          </ul>
        </div>
      )}

      {later.length > 0 && (
        <div data-testid="section-upcoming">
          <SectionTitle>Upcoming</SectionTitle>
          <DayGroups games={later} now={now} testId="list-upcoming" />
        </div>
      )}

      {hasPast && (
        <div>
          <button
            type="button"
            data-testid="btn-show-past"
            onClick={schedule.togglePast}
            className="min-h-[44px] w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm font-medium text-white/80 active:bg-white/10"
          >
            {pastOpen ? 'Hide past games' : 'Past games'}
          </button>
          {pastOpen && (
            <div data-testid="section-past" className="mt-4">
              <DayGroups games={past} now={now} />
              <ul aria-hidden="true">
                <li ref={sentinel} />
              </ul>
              {loadingPast && <p className="mt-2 text-center text-sm text-white/50">Loading…</p>}
              {pastHasMore && !loadingPast && (
                <button
                  type="button"
                  data-testid="btn-load-more-past"
                  onClick={loadMorePast}
                  className="mt-3 min-h-[44px] w-full rounded-xl border border-white/10 px-4 text-sm text-white/70"
                >
                  Load more
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

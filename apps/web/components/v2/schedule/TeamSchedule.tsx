/**
 * The schedule on a team page. Games that are on now come first (one: go straight to it; several:
 * parents pick), then what is next, and the past only when a parent asks for it.
 */

'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { PaywallModal } from '@/components/PaywallModal';
import { seasonEndLabel, type SeasonPassOffer } from '@/lib/season-pass';

import { useReportScheduleSlot } from './ScheduleSlot';
import { useTeamSchedule, type ScheduleGame } from './useTeamSchedule';

function usd(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

function when(game: ScheduleGame): string {
  return game.startsAt ? new Date(game.startsAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Time to be announced';
}

function Swatch({ side, slug, color, accent }: { side: 'home' | 'away'; slug: string; color: string | null; accent: string | null }) {
  return (
    <span
      data-testid={`swatch-${side}-${slug}`}
      className="inline-block h-4 w-4 rounded-full border-2"
      style={{ backgroundColor: color ?? '#9ca3af', borderColor: accent ?? color ?? '#9ca3af' }}
      aria-hidden="true"
    />
  );
}

function GameCard({ game, highlight }: { game: ScheduleGame; highlight?: boolean }) {
  const badge =
    game.state === 'live' ? 'Live' : game.state === 'starting_soon' ? 'Starting soon' : game.state === 'past' ? 'Final' : null;
  return (
    <li
      data-testid={highlight ? 'card-next-game' : `card-game-${game.slug}`}
      className={`rounded-lg border p-3 ${highlight ? 'border-primary' : 'border-border'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swatch side="home" slug={game.slug} color={game.homeColor} accent={game.homeAccent} />
          <span className="font-medium">{game.title}</span>
          <Swatch side="away" slug={game.slug} color={game.awayColor} accent={game.awayAccent} />
        </div>
        {badge && (
          <span className={`text-xs font-semibold ${game.state === 'live' ? 'text-red-600' : 'text-muted-foreground'}`}>{badge}</span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          {when(game)}
          {game.score && (
            <span className="ml-2 font-semibold text-foreground">
              {game.score.home} – {game.score.away}
            </span>
          )}
        </span>
        <span className="flex items-center gap-3">
          <span>{game.paid ? usd(game.priceInCents) : 'Free'}</span>
          <a
            href={game.path}
            data-testid={`link-watch-${game.slug}`}
            className="rounded bg-primary px-3 py-1 text-sm text-primary-foreground"
          >
            {game.state === 'live' || game.state === 'starting_soon' ? 'Watch' : 'Open'}
          </a>
        </span>
      </div>
    </li>
  );
}

/** The team page's season pass: one purchase for every game until the season ends. */
function SeasonPassCard({ parentSlug, offer }: { parentSlug: string; offer: SeasonPassOffer }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="card-season-pass" className="flex items-center justify-between gap-3 rounded-lg border p-3">
      <span>
        <strong>Season pass{offer.label ? ` (${offer.label})` : ''}</strong> · {usd(offer.priceInCents)} · every game
        through {seasonEndLabel(offer.endsAt)}
      </span>
      <button
        type="button"
        data-testid="btn-buy-season-pass"
        onClick={() => setOpen(true)}
        className="min-h-[44px] rounded bg-primary px-3 py-1 text-sm text-primary-foreground"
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

export function TeamSchedule({ parentSlug }: { parentSlug: string }) {
  const schedule = useTeamSchedule(parentSlug);
  const router = useRouter();
  const wantsAll = Boolean(useSearchParams()?.get('all'));
  const sentinel = useRef<HTMLLIElement | null>(null);
  const { loaded, live, upcoming, past, hasPast, pastOpen, pastHasMore, loadingPast, loadMorePast, seasonPass } =
    schedule;

  // One game is on and watchable: take the parent straight to it.
  const onlyLive = live.length === 1 && live[0]!.state === 'live' ? live[0]! : null;
  useEffect(() => {
    if (loaded && onlyLive && !wantsAll) router.replace(onlyLive.path);
  }, [loaded, onlyLive, wantsAll, router]);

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
  // On a phone the schedule has its own tab; on the team page it opens first.
  useReportScheduleSlot(visible, true);

  if (!visible) return null;

  const [next, ...rest] = upcoming;
  const nextIsHighlighted = live.length === 0 && next !== undefined;
  const later = nextIsHighlighted ? rest : upcoming;

  return (
    <section data-testid={`schedule-${parentSlug}`} className="mx-auto w-full max-w-3xl space-y-4 p-4">
      {seasonPass && <SeasonPassCard parentSlug={parentSlug} offer={seasonPass} />}

      {live.length > 0 && (
        <div data-testid="section-live">
          <h2 className="mb-2 text-lg font-semibold">{live.length > 1 ? 'On now: pick a game' : 'On now'}</h2>
          <ul className="space-y-2">
            {live.map((g) => (
              <GameCard key={g.slug} game={g} />
            ))}
          </ul>
        </div>
      )}

      {nextIsHighlighted && (
        <div>
          <h2 className="mb-2 text-lg font-semibold">Next game</h2>
          <ul>
            <GameCard game={next} highlight />
          </ul>
        </div>
      )}

      {later.length > 0 && (
        <div data-testid="section-upcoming">
          <h2 className="mb-2 text-lg font-semibold">Upcoming</h2>
          <ul className="space-y-2" data-testid="list-upcoming">
            {later.map((g) => (
              <GameCard key={g.slug} game={g} />
            ))}
          </ul>
        </div>
      )}

      {hasPast && (
        <div>
          <button
            type="button"
            data-testid="btn-show-past"
            onClick={schedule.togglePast}
            className="rounded border border-border px-3 py-2 text-sm"
          >
            {pastOpen ? 'Hide past games' : 'Past games'}
          </button>
          {pastOpen && (
            <div data-testid="section-past" className="mt-3">
              <ul className="space-y-2">
                {past.map((g) => (
                  <GameCard key={g.slug} game={g} />
                ))}
                <li ref={sentinel} aria-hidden="true" />
              </ul>
              {loadingPast && <p className="mt-2 text-sm text-muted-foreground">Loading…</p>}
              {pastHasMore && !loadingPast && (
                <button
                  type="button"
                  data-testid="btn-load-more-past"
                  onClick={loadMorePast}
                  className="mt-2 rounded border border-border px-3 py-2 text-sm"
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

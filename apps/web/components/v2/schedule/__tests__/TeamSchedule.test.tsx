/**
 * The schedule on a team page: what is on now, what is next, and the past on request.
 * With one game on, parents go straight to it; with two or more they choose.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '@/lib/api-client';

import { ScheduleSlotProvider } from '../ScheduleSlot';
import { TeamSchedule } from '../TeamSchedule';

const replace = vi.fn();
const search = { value: '' };

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock('@/lib/api-client', () => ({ apiRequest: vi.fn() }));

const api = vi.mocked(apiRequest);

function game(slug: string, over: Record<string, unknown> = {}) {
  return {
    slug,
    title: `TCHS vs ${slug}`,
    path: `/direct/tchs/${slug}`,
    startsAt: '2099-03-01T16:00:00.000Z',
    endsAt: null,
    state: 'upcoming',
    hasStream: false,
    homeTeam: 'TCHS',
    awayTeam: slug,
    homeColor: '#003366',
    homeAccent: '#ffcc00',
    awayColor: '#cc0000',
    awayAccent: null,
    score: null,
    paid: false,
    priceInCents: 0,
    ...over,
  };
}

type Pages = {
  live?: object[];
  upcoming?: object[];
  past?: object[];
  pastCursor?: string | null;
  pastNext?: object[];
  seasonPass?: object | null;
};

/** Answers each section of the schedule. */
function schedule({ live = [], upcoming = [], past = [], pastCursor = null, pastNext = [], seasonPass = null }: Pages) {
  api.mockImplementation((path: string) => {
    const url = new URL(path, 'http://x');
    const section = url.searchParams.get('section');
    if (section === 'live') return Promise.resolve({ games: live, nextCursor: null, seasonPass });
    if (section === 'upcoming') return Promise.resolve({ games: upcoming, nextCursor: null, seasonPass });
    if (url.searchParams.get('cursor')) return Promise.resolve({ games: pastNext, nextCursor: null });
    return Promise.resolve({ games: past, nextCursor: pastCursor });
  });
}

async function show() {
  render(<TeamSchedule parentSlug="tchs" />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  search.value = '';
});

describe('TeamSchedule', () => {
  it('shows nothing at all for a team page with no games', async () => {
    schedule({});
    await show();

    expect(screen.queryByTestId('schedule-tchs')).not.toBeInTheDocument();
  });

  it("tells the phone layout where the schedule page is, so its Schedule tab can open it", async () => {
    schedule({ upcoming: [game('rovers')] });
    const report = vi.fn();
    render(
      <ScheduleSlotProvider report={report}>
        <TeamSchedule parentSlug="tchs" />
      </ScheduleSlotProvider>
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(report).toHaveBeenLastCalledWith('/direct/tchs/schedule');
  });

  it('offers no Schedule tab when the team has no games', async () => {
    schedule({});
    const report = vi.fn();
    render(
      <ScheduleSlotProvider report={report}>
        <TeamSchedule parentSlug="tchs" />
      </ScheduleSlotProvider>
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(report).not.toHaveBeenCalledWith('/direct/tchs/schedule');
  });

  it('links from under the video to the full schedule page', async () => {
    schedule({ upcoming: [game('rovers')] });
    await show();

    expect(screen.getByTestId('link-full-schedule')).toHaveAttribute('href', '/direct/tchs/schedule');
  });

  it('on the schedule page, never moves the parent to a live game, and has no video', async () => {
    schedule({ live: [game('rovers', { state: 'live', hasStream: true, score: { home: 1, away: 0 } })] });
    render(<TeamSchedule parentSlug="tchs" variant="page" />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByTestId('link-watch-rovers')).toHaveAttribute('href', '/direct/tchs/rovers');
    expect(screen.getByTestId('card-game-rovers')).toHaveTextContent('Watch');
    expect(document.querySelector('video')).toBeNull();
    expect(screen.queryByTestId('link-full-schedule')).not.toBeInTheDocument();
  });

  it('shows the empty message on the schedule page when there are no games', async () => {
    schedule({});
    render(<TeamSchedule parentSlug="tchs" variant="page" emptyState={<p data-testid="schedule-empty">None</p>} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.getByTestId('schedule-empty')).toBeInTheDocument();
  });

  it('shows no score before a game starts, and the score once it has', async () => {
    schedule({
      upcoming: [game('rovers'), game('lions', { score: { home: 0, away: 0 } })],
      past: [game('old', { state: 'past', score: { home: 3, away: 2 } })],
    });
    await show();

    expect(screen.getByTestId('card-game-lions')).not.toHaveTextContent('0 – 0');
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-show-past'));
    });
    await waitFor(() => expect(screen.getByTestId('card-game-old')).toHaveTextContent('3 – 2'));
    expect(screen.getByTestId('card-game-old')).toHaveTextContent('Final');
  });

  it('groups games under their day', async () => {
    schedule({
      upcoming: [
        game('a', { startsAt: '2099-03-01T16:00:00.000Z' }),
        game('b', { startsAt: '2099-03-01T18:00:00.000Z' }),
        game('c', { startsAt: '2099-03-01T19:00:00.000Z' }),
        game('d', { startsAt: '2099-03-05T16:00:00.000Z' }),
      ],
    });
    await show();

    const days = Array.from(screen.getByTestId('list-upcoming').querySelectorAll('h3')).map((h) => h.textContent);
    expect(days).toHaveLength(2);
  });

  it('sells the season pass from the team page', async () => {
    schedule({
      upcoming: [game('rovers')],
      seasonPass: { priceInCents: 5000, startsAt: null, endsAt: '2027-03-01T18:00:00.000Z', label: '2026–27 Soccer' },
    });
    await show();

    const card = screen.getByTestId('card-season-pass');
    expect(card).toHaveTextContent('Season pass');
    expect(card).toHaveTextContent('$50.00');
    expect(card).toHaveTextContent('Mar 1');
    fireEvent.click(screen.getByTestId('btn-buy-season-pass'));
    expect(screen.getByTestId('paywall-season-note')).toHaveTextContent('$50.00');
    expect(screen.queryByTestId('choice-ticket')).not.toBeInTheDocument();
  });

  it('shows no season pass card when none is sold', async () => {
    schedule({ upcoming: [game('rovers')] });
    await show();
    expect(screen.queryByTestId('card-season-pass')).not.toBeInTheDocument();
  });

  it('highlights the next game when nothing is on, with the rest after it in order', async () => {
    schedule({ upcoming: [game('rovers'), game('lions'), game('bears')] });
    await show();

    expect(screen.getByTestId('card-next-game')).toHaveTextContent('TCHS vs rovers');
    const list = screen.getByTestId('list-upcoming').querySelectorAll('[data-testid^="card-game-"]');
    expect(Array.from(list).map((c) => c.getAttribute('data-testid'))).toEqual(['card-game-lions', 'card-game-bears']);
    expect(screen.queryByTestId('section-live')).not.toBeInTheDocument();
  });

  it('takes a parent straight to the one game that is on', async () => {
    schedule({ live: [game('rovers', { state: 'live', hasStream: true })], upcoming: [game('lions')] });
    await show();

    expect(replace).toHaveBeenCalledWith('/direct/tchs/rovers');
  });

  it('does not send them anywhere when they came here to see the schedule', async () => {
    search.value = 'all=1';
    schedule({ live: [game('rovers', { state: 'live', hasStream: true })] });
    await show();

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByTestId('card-game-rovers')).toBeInTheDocument();
  });

  it('lets them pick when two games are on, and plays neither', async () => {
    schedule({
      live: [
        game('rovers', { state: 'live', hasStream: true, score: { home: 2, away: 1 } }),
        game('lions', { state: 'live', hasStream: true, paid: true, priceInCents: 500 }),
      ],
    });
    await show();

    expect(replace).not.toHaveBeenCalled();
    const live = screen.getByTestId('section-live');
    expect(live).toHaveTextContent('TCHS vs rovers');
    expect(live).toHaveTextContent('2 – 1');
    expect(screen.getByTestId('card-game-lions')).toHaveTextContent('$5.00');
    expect(screen.getByTestId('card-game-rovers')).toHaveTextContent('Free');
    expect(screen.getByTestId('link-watch-rovers')).toHaveAttribute('href', '/direct/tchs/rovers');
    expect(live.querySelector('video')).toBeNull();
  });

  it('does not redirect for a game that is on but has no stream yet, and says it is starting soon', async () => {
    schedule({ live: [game('rovers', { state: 'starting_soon' })] });
    await show();

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByTestId('card-game-rovers')).toHaveTextContent('Starting soon');
  });

  it("paints a card in each side's color and accent", async () => {
    schedule({ upcoming: [game('rovers')] });
    await show();

    const home = screen.getByTestId('swatch-home-rovers');
    const away = screen.getByTestId('swatch-away-rovers');
    expect(home).toHaveStyle({ backgroundColor: '#003366' });
    expect(home).toHaveStyle({ borderColor: '#ffcc00' });
    expect(away).toHaveStyle({ backgroundColor: '#cc0000' });
  });

  it('keeps past games hidden until asked; it only checks that there are some', async () => {
    schedule({ upcoming: [game('rovers')], past: [game('old', { state: 'past' })] });
    await show();

    expect(screen.queryByTestId('section-past')).not.toBeInTheDocument();
    expect(screen.queryByTestId('card-game-old')).not.toBeInTheDocument();
    expect(screen.getByTestId('btn-show-past')).toBeInTheDocument();
    const probe = api.mock.calls.map(([p]) => String(p)).find((p) => p.includes('section=past'));
    expect(probe).toContain('limit=1');
  });

  it('offers no past button when there are no past games', async () => {
    schedule({ upcoming: [game('rovers')] });
    await show();

    expect(screen.queryByTestId('btn-show-past')).not.toBeInTheDocument();
  });

  it('still shows a team whose only games are over, so parents can find the replays', async () => {
    schedule({ past: [game('old', { state: 'past' })] });
    await show();

    expect(screen.getByTestId('schedule-tchs')).toBeInTheDocument();
    expect(screen.getByTestId('btn-show-past')).toBeInTheDocument();
  });

  it('loads the past games when asked, and more as they run out', async () => {
    schedule({
      upcoming: [game('rovers')],
      past: [game('old1', { state: 'past' })],
      pastCursor: 'c1',
      pastNext: [game('old2', { state: 'past' })],
    });
    await show();

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-show-past'));
    });
    await waitFor(() => expect(screen.getByTestId('card-game-old1')).toBeInTheDocument());
    expect(screen.queryByTestId('card-game-old2')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-load-more-past'));
    });
    await waitFor(() => expect(screen.getByTestId('card-game-old2')).toBeInTheDocument());
    expect(screen.queryByTestId('btn-load-more-past')).not.toBeInTheDocument();
    expect(api.mock.calls.some(([p]) => String(p).includes('cursor=c1'))).toBe(true);
  });

  it('can hide the past games again', async () => {
    schedule({ upcoming: [game('rovers')], past: [game('old1', { state: 'past' })] });
    await show();

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-show-past'));
    });
    await waitFor(() => expect(screen.getByTestId('section-past')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('btn-show-past'));

    expect(screen.queryByTestId('section-past')).not.toBeInTheDocument();
  });

  it('stays quiet, rather than breaking the page, when the schedule cannot load', async () => {
    api.mockRejectedValue(new Error('offline'));
    await show();

    expect(screen.queryByTestId('schedule-tchs')).not.toBeInTheDocument();
  });
});

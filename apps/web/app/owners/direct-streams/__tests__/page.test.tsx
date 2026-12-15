/**
 * Direct Streams page: each game page's link is in plain sight, with a button that copies it.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/lib/api-client';

import OwnerDirectStreamsPage from '../page';

const push = vi.fn();
const replace = vi.fn();
const router = { push, replace };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    ownerPaymentsStatus: vi.fn(),
    ownerTeamGames: vi.fn(),
    createOwnerTeamGame: vi.fn(),
    ownerTeam: vi.fn(),
    ownerSeasonPass: vi.fn(),
  },
}));

const getPaymentsStatus = vi.mocked(apiClient.ownerPaymentsStatus);
const getTeam = vi.mocked(apiClient.ownerTeam);

function signedInAs(level: 'owner' | 'manager') {
  getTeam.mockResolvedValue({
    you: { id: 'u1', email: 'me@example.com', role: level === 'owner' ? 'owner_admin' : 'owner_manager', level },
    members: [],
  });
}
const mockFetch = vi.fn();
const writeText = vi.fn<[string], Promise<void>>();

const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => void store.clear(),
  },
});

function gamePage(slug: string, title: string, status = 'active') {
  return {
    id: `id-${slug}`,
    slug,
    title,
    status,
    paywallEnabled: false,
    priceInCents: 0,
    chatEnabled: true,
    scoreboardEnabled: false,
    listed: true,
    createdAt: '2026-11-22T12:00:00.000Z',
  };
}

function listAnswer(streams: ReturnType<typeof gamePage>[]) {
  mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ streams }) });
}

/** Opens the page and waits for the list it reads as it opens. */
async function renderPage() {
  render(<OwnerDirectStreamsPage />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** jsdom cannot open new tabs; stop it trying when a test clicks a link. */
function blockNavigation(event: Event) {
  event.preventDefault();
}

describe('OwnerDirectStreamsPage links', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    store.clear();
    localStorage.setItem('owner_token', 'owner-jwt');
    localStorage.setItem('owner_token_expires', new Date(Date.now() + 3_600_000).toISOString());
    global.fetch = mockFetch as unknown as typeof fetch;
    getPaymentsStatus.mockRejectedValue(new Error('no payments state in this test'));
    vi.mocked(apiClient.ownerTeamGames).mockResolvedValue({ games: [] });
    vi.mocked(apiClient.ownerSeasonPass).mockResolvedValue({ enabled: false, priceInCents: null, startsAt: null, endsAt: null, label: null });
    signedInAs('owner');
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    document.addEventListener('click', blockNavigation, { capture: true });
  });

  afterEach(() => {
    document.removeEventListener('click', blockNavigation, { capture: true });
  });

  it("shows each page's full link, with a button that copies it", async () => {
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks'), gamePage('jv-final', 'JV Final')]);

    await renderPage();

    expect(screen.getByTestId('table-direct-streams')).toBeInTheDocument();
    for (const slug of ['tigers-vs-hawks', 'jv-final']) {
      const row = screen.getByTestId(`row-direct-stream-${slug}`);
      const link = screen.getByTestId(`link-direct-${slug}`);
      expect(row).toContainElement(link);
      expect(link).toHaveAttribute('href', `${window.location.origin}/direct/${slug}`);
      expect(link).toHaveTextContent(`${window.location.host}/direct/${slug}`);
      expect(row).toContainElement(screen.getByTestId(`btn-copy-link-${slug}`));
    }
  });

  it("copies a link without opening the page's settings", async () => {
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-copy-link-tigers-vs-hawks'));
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/direct/tigers-vs-hawks`);
    expect(screen.getByTestId('btn-copy-link-tigers-vs-hawks')).toHaveTextContent('Copied');
    expect(screen.queryByText('Save Changes')).not.toBeInTheDocument();
  });

  it("opens the page without opening its settings", async () => {
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    fireEvent.click(screen.getByTestId('link-direct-tigers-vs-hawks'));

    expect(screen.queryByText('Save Changes')).not.toBeInTheDocument();
  });

  it('still opens the settings when the row itself is clicked', async () => {
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    fireEvent.click(screen.getByText('Tigers vs Hawks'));

    expect(screen.getByText('Save Changes')).toBeInTheDocument();
  });

  it('offers no copy button for an archived page', async () => {
    listAnswer([gamePage('old-game', 'Old Game', 'archived')]);
    await renderPage();

    expect(screen.getByTestId('link-direct-old-game')).toBeInTheDocument();
    expect(screen.queryByTestId('btn-copy-link-old-game')).not.toBeInTheDocument();
  });

  it('suggests the team page link from the team name', async () => {
    listAnswer([]);
    await renderPage();

    fireEvent.click(screen.getByTestId('btn-toggle-create-team-page'));
    fireEvent.change(screen.getByTestId('input-team-name'), {
      target: { value: 'Sting WTX Quinn 2009' },
    });

    expect(screen.getByTestId('input-team-slug')).toHaveValue('sting-wtx-quinn-2009');
  });
});

describe('OwnerDirectStreamsPage roles', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    store.clear();
    localStorage.setItem('owner_token', 'owner-jwt');
    localStorage.setItem('owner_token_expires', new Date(Date.now() + 3_600_000).toISOString());
    global.fetch = mockFetch as unknown as typeof fetch;
    getPaymentsStatus.mockRejectedValue(new Error('no payments state in this test'));
    vi.mocked(apiClient.ownerTeamGames).mockResolvedValue({ games: [] });
    vi.mocked(apiClient.ownerSeasonPass).mockResolvedValue({ enabled: false, priceInCents: null, startsAt: null, endsAt: null, label: null });
  });

  /** The body of the PATCH the page sent, or undefined if it sent none. */
  function savedBody(): Record<string, unknown> | undefined {
    const call = mockFetch.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH');
    return call ? JSON.parse((call[1] as RequestInit).body as string) : undefined;
  }

  it('shows an owner the price and paywall controls', async () => {
    signedInAs('owner');
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    fireEvent.click(screen.getByText('Tigers vs Hawks'));

    expect(screen.getByTestId('input-price-cents')).toBeInTheDocument();
    expect(screen.getByTestId('checkbox-paywall')).toBeInTheDocument();
    expect(screen.queryByTestId('notice-owner-only-price')).not.toBeInTheDocument();
  });

  it('hides the price and paywall from a manager, and says why', async () => {
    signedInAs('manager');
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    fireEvent.click(screen.getByText('Tigers vs Hawks'));

    expect(screen.queryByTestId('input-price-cents')).not.toBeInTheDocument();
    expect(screen.queryByTestId('checkbox-paywall')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hint-connect-payments')).not.toBeInTheDocument();
    expect(screen.getByTestId('notice-owner-only-price')).toHaveTextContent(
      'Only an owner can change the price or paywall.'
    );
  });

  it("sends a manager's save without the price or paywall", async () => {
    signedInAs('manager');
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    fireEvent.click(screen.getByText('Tigers vs Hawks'));
    await act(async () => {
      fireEvent.click(screen.getByText('Save Changes'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const body = savedBody();
    expect(body).toBeDefined();
    expect(body).not.toHaveProperty('paywallEnabled');
    expect(body).not.toHaveProperty('priceInCents');
    expect(body).toHaveProperty('title', 'Tigers vs Hawks');
  });

  it("sends an owner's save with the price and paywall", async () => {
    signedInAs('owner');
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    fireEvent.click(screen.getByText('Tigers vs Hawks'));
    await act(async () => {
      fireEvent.click(screen.getByText('Save Changes'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(savedBody()).toMatchObject({ paywallEnabled: false, priceInCents: 0 });
  });

  it('still shows an owner the controls when the team lookup fails', async () => {
    getTeam.mockRejectedValue(new Error('offline'));
    listAnswer([gamePage('tigers-vs-hawks', 'Tigers vs Hawks')]);
    await renderPage();

    fireEvent.click(screen.getByText('Tigers vs Hawks'));

    // The server is the gate; a failed lookup must not lock the page.
    expect(screen.getByTestId('input-price-cents')).toBeInTheDocument();
  });
});

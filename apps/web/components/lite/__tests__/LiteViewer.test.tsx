/**
 * LiteViewer Tests
 *
 * Mocks all reused data/auth hooks (pattern mirrors
 * DirectStreamPageBase.integration.test.tsx) and asserts the overlay state
 * matrix: scoreboard / chat / viewer-count / paywall / status.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

// jsdom here has no usable localStorage; the access token is stored per stream.
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  },
});

// --- Mocks ----------------------------------------------------------------
const mockApiRequest = vi.fn();
vi.mock('@/lib/api-client', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  ApiError: class ApiError extends Error {},
}));

const viewerState = {
  isUnlocked: true,
  token: 'vt',
  viewerId: 'viewer-1',
  isLoading: false,
  error: null,
  unlock: vi.fn(),
  setExternalIdentity: vi.fn(),
};
vi.mock('@/hooks/useViewerIdentity', () => ({
  useViewerIdentity: () => viewerState,
}));

vi.mock('@/hooks/useScoreboardData', () => ({
  useScoreboardData: () => ({
    homeTeam: { name: 'Home', score: 2, color: '#111' },
    awayTeam: { name: 'Away', score: 1, color: '#222' },
    period: 'Q2',
    time: '10:00',
    isLoading: false,
    error: null,
    saveError: null,
    updateScore: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('@/hooks/useGameChatV2', () => ({
  useGameChatV2: () => ({
    messages: [
      {
        id: 'm1',
        userName: 'Sam',
        userId: 'u1',
        userColor: '#3B82F6',
        message: 'hello',
        timestamp: new Date('2026-01-01'),
        isSystem: false,
      },
    ],
    sendMessage: vi.fn(),
    isConnected: true,
    isLoading: false,
    error: null,
    currentUserId: 'viewer-1',
    latestBroadcast: null,
    setLatestBroadcast: vi.fn(),
    latestGameEvent: null,
    setLatestGameEvent: vi.fn(),
  }),
}));

vi.mock('@/hooks/useViewerCount', () => ({
  useViewerCount: () => ({ count: 42 }),
}));

vi.mock('@/hooks/useViewportFullscreen', () => ({
  useViewportFullscreen: () => ({
    isFullscreen: false,
    isFakeFullscreen: false,
    isNativeSupported: true,
    enter: vi.fn(),
    exit: vi.fn(),
    toggle: vi.fn(),
  }),
}));

// Avoid hls.js in the player; we only care about overlay wiring here.
vi.mock('../LiteVideoPlayer', () => ({
  LiteVideoPlayer: () => <div data-testid="lite-video" />,
}));

import { LiteViewer } from '../LiteViewer';

const BOOTSTRAP = {
  slug: 'litetest',
  gameId: 'game-1',
  streamUrl: 'https://cdn.example.com/live.m3u8',
  title: 'Lite Test',
  chatEnabled: true,
  scoreboardEnabled: true,
  paywallEnabled: false,
  allowAnonymousChat: false,
  streamProvider: 'byo_hls',
  muxPlaybackId: null,
};

function renderViewer() {
  return render(
    <LiteViewer config={{ bootstrapUrl: '/api/direct/litetest/bootstrap', title: 'Lite Test' }} />
  );
}

describe('LiteViewer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.replaceState(null, '', '/lite/litetest');
    mockApiRequest.mockResolvedValue(BOOTSTRAP);
  });

  it('renders the wrapper + overlay layer + video', async () => {
    renderViewer();
    await waitFor(() => {
      expect(screen.getByTestId('lite-viewer-container')).toBeInTheDocument();
    });
    expect(screen.getByTestId('lite-overlay-layer')).toBeInTheDocument();
    expect(screen.getByTestId('lite-video')).toBeInTheDocument();
  });

  it('shows scoreboard, chat, and viewer count when enabled', async () => {
    renderViewer();
    await waitFor(() => expect(screen.getByTestId('lite-scoreboard')).toBeInTheDocument());
    expect(screen.getByTestId('lite-score-home')).toHaveTextContent('2');
    expect(screen.getByTestId('lite-score-away')).toHaveTextContent('1');
    expect(screen.getByTestId('lite-chat')).toBeInTheDocument();
    expect(screen.getByTestId('lite-viewer-count')).toHaveTextContent('42');
  });

  it('blocks content and hides overlays when the server says the stream is locked', async () => {
    mockApiRequest.mockResolvedValue({ ...BOOTSTRAP, paywallEnabled: true, priceInCents: 100, streamLocked: true, streamUrl: null });
    renderViewer();
    await waitFor(() => expect(screen.getByTestId('lite-paywall')).toBeInTheDocument());
    expect(screen.getByTestId('lite-paywall')).toHaveTextContent('$1.00');
    expect(screen.queryByTestId('lite-scoreboard')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lite-chat')).not.toBeInTheDocument();
  });

  it('sends the paid watch link token and plays when the server accepts it', async () => {
    window.history.replaceState(null, '', '/lite/litetest?access=tok-paid');
    mockApiRequest.mockResolvedValue({ ...BOOTSTRAP, paywallEnabled: true, priceInCents: 100, streamLocked: false });
    renderViewer();
    await waitFor(() => expect(screen.getByTestId('lite-scoreboard')).toBeInTheDocument());
    expect(screen.queryByTestId('lite-paywall')).not.toBeInTheDocument();
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/api/direct/litetest/bootstrap',
      expect.objectContaining({ headers: { 'x-fieldview-access': 'tok-paid' } }),
    );
    // Saved for the next visit, and removed from the address bar so it isn't shared.
    expect(localStorage.getItem('fv_access_litetest')).toBe('tok-paid');
    expect(window.location.search).toBe('');
  });

  it('drops a saved token the server no longer accepts', async () => {
    localStorage.setItem('fv_access_litetest', 'tok-revoked');
    mockApiRequest.mockResolvedValue({ ...BOOTSTRAP, paywallEnabled: true, priceInCents: 100, streamLocked: true, streamUrl: null });
    renderViewer();
    await waitFor(() => expect(screen.getByTestId('lite-paywall')).toBeInTheDocument());
    expect(localStorage.getItem('fv_access_litetest')).toBeNull();
  });

  it("saves a game's ticket for that game only", async () => {
    window.history.replaceState(null, '', '/lite/litetest/game-2?access=tok-game-2');
    localStorage.setItem('fv_access_litetest/game-1', 'tok-game-1');
    mockApiRequest.mockResolvedValue({ ...BOOTSTRAP, paywallEnabled: true, priceInCents: 100, streamLocked: false });
    render(<LiteViewer config={{ bootstrapUrl: '/api/direct/litetest%2Fgame-2/bootstrap', title: 'Lite Test' }} />);
    await waitFor(() => expect(screen.getByTestId('lite-scoreboard')).toBeInTheDocument());
    expect(localStorage.getItem('fv_access_litetest/game-2')).toBe('tok-game-2');
    expect(localStorage.getItem('fv_access_litetest/game-1')).toBe('tok-game-1');
    expect(localStorage.getItem('fv_access_litetest')).toBeNull();
  });

  it("keeps the team page's ticket when a game refuses it", async () => {
    localStorage.setItem('fv_access_litetest', 'tok-team');
    mockApiRequest.mockResolvedValue({ ...BOOTSTRAP, paywallEnabled: true, priceInCents: 100, streamLocked: true, streamUrl: null });
    render(<LiteViewer config={{ bootstrapUrl: '/api/direct/litetest%2Fgame-2/bootstrap', title: 'Lite Test' }} />);
    await waitFor(() => expect(screen.getByTestId('lite-paywall')).toBeInTheDocument());
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/api/direct/litetest%2Fgame-2/bootstrap',
      expect.objectContaining({ headers: { 'x-fieldview-access': 'tok-team' } }),
    );
    expect(localStorage.getItem('fv_access_litetest')).toBe('tok-team');
  });

  it('sends a locked-out parent to the full game page to pay', async () => {
    mockApiRequest.mockResolvedValue({ ...BOOTSTRAP, paywallEnabled: true, priceInCents: 100, streamLocked: true, streamUrl: null });
    renderViewer();
    await waitFor(() => expect(screen.getByTestId('lite-paywall-unlock')).toBeInTheDocument());
    expect(screen.getByTestId('lite-paywall-unlock')).toHaveAttribute('href', '/direct/litetest');
  });

  it('sends an event page\'s parent to that event\'s full page', async () => {
    mockApiRequest.mockResolvedValue({ ...BOOTSTRAP, paywallEnabled: true, priceInCents: 100, streamLocked: true, streamUrl: null });
    render(<LiteViewer config={{ bootstrapUrl: '/api/direct/litetest%2Fgame-1/bootstrap', title: 'Lite Test' }} />);
    await waitFor(() => expect(screen.getByTestId('lite-paywall-unlock')).toBeInTheDocument());
    expect(screen.getByTestId('lite-paywall-unlock')).toHaveAttribute('href', '/direct/litetest/game-1');
  });

  it('surfaces an error if bootstrap fails', async () => {
    mockApiRequest.mockRejectedValueOnce(new Error('boom'));
    renderViewer();
    await waitFor(() =>
      expect(screen.getByTestId('lite-bootstrap-error')).toBeInTheDocument()
    );
  });
});

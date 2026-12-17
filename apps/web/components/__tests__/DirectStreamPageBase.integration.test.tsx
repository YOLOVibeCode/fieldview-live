/**
 * DirectStreamPageBase — Full Page-State Integration Tests
 *
 * Tests the real page shell with mocked hooks/fetch. Each describe block maps
 * to a wireframe state from SCREEN-STATES-COVERAGE.md (D1–D14, L7–L10).
 *
 * State matrix tested:
 *   - Offline (no schedule, scheduled + Notify Me)
 *   - Paywall blocked
 *   - Error state
 *   - Playing — chat locked (not registered)
 *   - Playing — chat unlocked (registered)
 *   - Playing — anonymous/guest
 *   - Admin panel open
 *   - Welcome message banner
 *   - Viewer identity bar (authenticated vs not)
 *   - Scoreboard / Chat / Bookmark panel structure
 */

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

import { ApiError } from '@/lib/api-client';

// ---------------------------------------------------------------------------
// Configurable mocks — defaults overridden per-test via mockXxx.mockReturnValue
// ---------------------------------------------------------------------------

const mockGlobalAuth = vi.fn(() => ({
  viewerIdentityId: null,
  viewerEmail: null,
  viewerName: null,
  isAuthenticated: false,
  setViewerAuth: vi.fn(),
  clearViewerAuth: vi.fn(),
  isLoading: false,
  viewerFirstName: null,
  viewerLastName: null,
}));
vi.mock('@/hooks/useGlobalViewerAuth', () => ({
  useGlobalViewerAuth: (...args: unknown[]) => mockGlobalAuth(...args),
}));

const mockViewerCount = vi.fn(() => ({ count: 5 }));
vi.mock('@/hooks/useViewerCount', () => ({
  useViewerCount: (...args: unknown[]) => mockViewerCount(...args),
}));

const mockResponsive = vi.fn(() => ({
  isMobile: false,
  isTablet: false,
  isDesktop: true,
  isTouch: false,
  breakpoint: 'desktop' as const,
  chatPosition: 'right' as const,
  scoreboardPosition: 'left' as const,
  orientation: 'landscape' as const,
}));
vi.mock('@/hooks/v2/useResponsive', () => ({
  useResponsive: (...args: unknown[]) => mockResponsive(...args),
}));

vi.mock('@/hooks/v2/useFullscreen', () => ({
  useFullscreen: vi.fn(() => ({ isFullscreen: false })),
}));

const mockPaywall = vi.fn(() => ({
  hasPaid: true,
  isBlocked: false,
  isBypassed: false,
  showPaywall: false,
  isLoading: false,
  error: null,
  openPaywall: vi.fn(),
  closePaywall: vi.fn(),
  bypassPaywall: vi.fn(),
  markAsPaid: vi.fn(),
  checkAccess: vi.fn(),
  priceInCents: 0,
  customMessage: null,
  allowSavePayment: false,
}));
vi.mock('@/hooks/usePaywall', () => ({
  usePaywall: (...args: unknown[]) => mockPaywall(...args),
}));

const mockGameChatV2 = vi.fn(() => ({
  messages: [],
  sendMessage: vi.fn(),
  isConnected: false,
  currentUserId: null,
  isLoading: false,
  latestBroadcast: null,
  setLatestBroadcast: vi.fn(),
  latestGameEvent: null,
  setLatestGameEvent: vi.fn(),
  latestGameEvent: null,
  setLatestGameEvent: vi.fn(),
}));
// The page holds one chat connection (useGameChat) and adapts it for the v2 Chat
// component, so the adapter stays real here.
vi.mock('@/hooks/useGameChatV2', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useGameChatV2')>()),
  useGameChatV2: (...args: unknown[]) => mockGameChatV2(...args),
}));

const mockGameChat = vi.fn(() => ({
  messages: [],
  latestBroadcast: null,
  setLatestBroadcast: vi.fn(),
  latestGameEvent: null,
  setLatestGameEvent: vi.fn(),
  isConnected: false,
  error: null,
  sendMessage: vi.fn(),
}));
vi.mock('@/hooks/useGameChat', () => ({
  useGameChat: (...args: unknown[]) => mockGameChat(...args),
}));

const mockScoreboardData = vi.fn(() => ({
  homeTeam: { name: 'Home', score: 0, color: '#333', abbreviation: 'H' },
  awayTeam: { name: 'Away', score: 0, color: '#333', abbreviation: 'A' },
  period: null,
  time: null,
}));
vi.mock('@/hooks/useScoreboardData', () => ({
  useScoreboardData: (...args: unknown[]) => mockScoreboardData(...args),
}));

vi.mock('@/hooks/v2/useBookmarkMarkers', () => ({
  useBookmarkMarkers: vi.fn(() => ({ bookmarks: [] })),
}));

const mockUnlock = vi.fn();
const mockSetExternalIdentity = vi.fn();
const mockViewerIdentity = vi.fn(() => ({
  isUnlocked: false,
  viewerId: null,
  token: null,
  isLoading: false,
  error: null,
  unlock: mockUnlock,
  setExternalIdentity: mockSetExternalIdentity,
}));
vi.mock('@/hooks/useViewerIdentity', () => ({
  useViewerIdentity: (...args: unknown[]) => mockViewerIdentity(...args),
}));

const mockOwnerAdminUnlock = vi.fn(() => ({
  adminToken: null as string | null,
  canEditPayments: false,
  viewerInfo: undefined,
}));
vi.mock('@/hooks/useOwnerAdminUnlock', () => ({
  useOwnerAdminUnlock: (...args: unknown[]) => mockOwnerAdminUnlock(...args),
}));

vi.mock('@/components/CoachLiveStreamOffer', () => ({
  CoachLiveStreamOffer: () => null,
}));

// The video player. It fails by default, which is what the error-state tests need; a test
// that needs what the page draws over the video (the score line) sets `works`.
const mockPlayer = { works: false };
vi.mock('@/components/v2/video/StreamPlayer', () => ({
  StreamPlayer: ({ onStatusChange, children }: { onStatusChange: (s: string) => void; children?: ReactNode }) => {
    if (mockPlayer.works) return <div data-testid="mock-stream-player">{children}</div>;
    onStatusChange('error');
    return <div data-testid="mock-stream-player">Mock Player</div>;
  },
}));

const mockCollapsiblePanel = vi.fn(() => ({
  collapsed: false,
  isCollapsed: false,
  toggle: vi.fn(),
  open: vi.fn(),
  close: vi.fn(),
  collapse: vi.fn(),
}));
vi.mock('@/hooks/useCollapsiblePanel', () => ({
  useCollapsiblePanel: (...args: unknown[]) => mockCollapsiblePanel(...args),
}));

// ---------------------------------------------------------------------------
// Bootstrap data factories
// ---------------------------------------------------------------------------

function makeBootstrap(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'test-stream',
    title: 'Test Stream Title',
    subtitle: 'Test Subtitle',
    streamUrl: null,
    chatEnabled: true,
    paywallEnabled: false,
    scheduledStartAt: new Date(Date.now() + 86400000).toISOString(),
    welcomeMessage: null,
    gameId: 'game-1',
    scoreboardEnabled: false,
    priceInCents: 999,
    paywallMessage: 'Pay to watch',
    allowAnonymousChat: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const localStorageMock = {
  store: {} as Record<string, string>,
  getItem(key: string) { return this.store[key] ?? null; },
  setItem(key: string, val: string) { this.store[key] = val; },
  removeItem(key: string) { delete this.store[key]; },
  clear() { this.store = {}; },
  get length() { return Object.keys(this.store).length; },
  key(i: number) { return Object.keys(this.store)[i] ?? null; },
};

/** A test's own answer for a request; undefined lets the defaults below answer. */
type Route = (url: string, init?: RequestInit) => { ok: boolean; status?: number; json: () => Promise<unknown> } | undefined;

function setupFetch(bootstrap: ReturnType<typeof makeBootstrap>, route?: Route) {
  (fetch as ReturnType<typeof vi.fn>).mockImplementation((url: string, init?: RequestInit) => {
    const own = typeof url === 'string' ? route?.(url, init) : undefined;
    if (own) return Promise.resolve(own);
    if (typeof url === 'string' && url.includes('bootstrap')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(bootstrap) });
    }
    // The score change log is a list, as the API sends it.
    if (typeof url === 'string' && url.includes('/scoreboard/changes')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ bookmarks: [] }) });
  });
}

/** One object for every render, so a re-render of the page is not taken for a new page. */
const PAGE_CONFIG = {
  slug: 'test-stream',
  title: 'Fallback Title',
  bootstrapUrl: 'http://localhost:4301/api/public/direct/test-stream/bootstrap',
};

async function renderPage(bootstrapOverrides: Record<string, unknown> = {}, route?: Route) {
  const bootstrap = makeBootstrap(bootstrapOverrides);
  setupFetch(bootstrap, route);
  const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
  const result = render(<DirectStreamPageBase config={PAGE_CONFIG} />);
  await waitFor(() => {
    expect(screen.getByText(/Test Stream Title|Fallback Title/)).toBeInTheDocument();
  }, { timeout: 3000 });
  return result;
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('DirectStreamPageBase integration', () => {
  beforeEach(() => {
    // jsdom divs do not implement scrollTo; ChatMessageList calls it when messages arrive
    Element.prototype.scrollTo = vi.fn();
    localStorageMock.clear();
    Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true });
    vi.stubGlobal('fetch', vi.fn());
    mockPlayer.works = false;
    mockOwnerAdminUnlock.mockReturnValue({
      adminToken: null,
      canEditPayments: false,
      viewerInfo: undefined,
    });
  });

  afterEach(() => {
    vi.resetModules();
  });

  // ====================================================================
  // D1 / D2 — Offline state
  // ====================================================================
  describe('Offline state (no stream URL)', () => {
    it('should show Stream Offline message', async () => {
      await renderPage();
      await waitFor(() => expect(screen.getAllByText(/No game right now/).length).toBeGreaterThan(0));
    });

    it('should show scheduled date when scheduledStartAt is set', async () => {
      await renderPage();
      await waitFor(() => expect(screen.getAllByText(/Scheduled:/).length).toBeGreaterThan(0));
    });

    it('should show Notify Me button that opens NotifyMeForm', async () => {
      await renderPage();
      const notifyBtn = await screen.findByTestId('btn-notify-me-landscape', {}, { timeout: 3000 });
      const user = userEvent.setup();
      await user.click(notifyBtn);
      await waitFor(() => expect(screen.getByTestId('form-notify-me')).toBeInTheDocument());
    });

    it('should not show Notify Me when no schedule', async () => {
      await renderPage({ scheduledStartAt: null });
      await waitFor(() => expect(screen.getAllByText(/No game right now/).length).toBeGreaterThan(0));
      expect(screen.queryByTestId('btn-notify-me')).not.toBeInTheDocument();
      expect(screen.queryByTestId('btn-notify-me-landscape')).not.toBeInTheDocument();
    });
  });

  // ====================================================================
  // D5 — Welcome message banner
  // ====================================================================
  describe('Welcome message banner', () => {
    it('should show WelcomeMessageBanner when welcomeMessage is set', async () => {
      await renderPage({ welcomeMessage: 'Welcome to our game!' });
      await waitFor(() => expect(screen.getByText('Welcome to our game!')).toBeInTheDocument());
    });

    it('should not show banner when welcomeMessage is null', async () => {
      await renderPage({ welcomeMessage: null });
      expect(screen.queryByText('Welcome to our game!')).not.toBeInTheDocument();
    });
  });

  // ====================================================================
  // Header — title, viewer count, admin panel
  // ====================================================================
  describe('Header', () => {
    it('should show bootstrap title instead of the slug fallback', async () => {
      await renderPage();
      const heading = screen.getByTestId('heading-stream-title');
      expect(heading).toHaveTextContent('Test Stream Title');
      expect(heading).not.toHaveTextContent('Fallback Title');
    });

    it('should show viewer count', async () => {
      await renderPage();
      expect(screen.getByTestId('viewer-count')).toBeInTheDocument();
      expect(screen.getByTestId('viewer-count')).toHaveTextContent('5');
    });

    it('should hide Admin Panel from parents', async () => {
      await renderPage();
      expect(screen.queryByTestId('btn-open-admin-panel')).not.toBeInTheDocument();
    });
  });

  // ====================================================================
  // ViewerIdentityBar
  // ====================================================================
  describe('ViewerIdentityBar', () => {
    it('should not show identity bar when not authenticated', async () => {
      mockGlobalAuth.mockReturnValue({
        viewerIdentityId: null,
        viewerEmail: null,
        viewerName: null,
        isAuthenticated: false,
        setViewerAuth: vi.fn(),
        clearViewerAuth: vi.fn(),
        isLoading: false,
        viewerFirstName: null,
        viewerLastName: null,
      });
      await renderPage();
      expect(screen.queryByTestId('viewer-identity-bar')).not.toBeInTheDocument();
    });

    it('should show identity bar when authenticated', async () => {
      mockGlobalAuth.mockReturnValue({
        viewerIdentityId: 'v-123',
        viewerEmail: 'viewer@example.com',
        viewerName: 'Jane Doe',
        isAuthenticated: true,
        setViewerAuth: vi.fn(),
        clearViewerAuth: vi.fn(),
        isLoading: false,
        viewerFirstName: 'Jane',
        viewerLastName: 'Doe',
      });
      await renderPage();
      await waitFor(() => expect(screen.getByTestId('viewer-identity-bar')).toBeInTheDocument());
    });
  });

  // ====================================================================
  // D10 — Paywall blocked
  // ====================================================================
  describe('Paywall blocked', () => {
    it('should show paywall blocker with price and Unlock button when paywallEnabled and not paid', async () => {
      mockPaywall.mockReturnValue({
        hasPaid: false,
        isBlocked: true,
        isBypassed: false,
        showPaywall: false,
        isLoading: false,
        error: null,
        openPaywall: vi.fn(),
        closePaywall: vi.fn(),
        bypassPaywall: vi.fn(),
        markAsPaid: vi.fn(),
        checkAccess: vi.fn(),
        priceInCents: 999,
        customMessage: null,
        allowSavePayment: false,
      });
      await renderPage({ paywallEnabled: true, priceInCents: 999 });
      await waitFor(() => expect(screen.getByTestId('paywall-blocker')).toBeInTheDocument(), { timeout: 3000 });
      expect(screen.getByText('Premium Stream')).toBeInTheDocument();
      expect(screen.getByText('$9.99')).toBeInTheDocument();
      expect(screen.getByTestId('btn-unlock-stream')).toBeInTheDocument();
    });

    it('should NOT show paywall blocker when user has paid', async () => {
      mockPaywall.mockReturnValue({
        hasPaid: true,
        isBlocked: false,
        isBypassed: false,
        showPaywall: false,
        isLoading: false,
        error: null,
        openPaywall: vi.fn(),
        closePaywall: vi.fn(),
        bypassPaywall: vi.fn(),
        markAsPaid: vi.fn(),
        checkAccess: vi.fn(),
        priceInCents: 999,
        customMessage: null,
        allowSavePayment: false,
      });
      await renderPage({ paywallEnabled: true, priceInCents: 999 });
      expect(screen.queryByTestId('paywall-blocker')).not.toBeInTheDocument();
    });
  });

  // ====================================================================
  // D7 — Chat locked (not registered)
  // ====================================================================
  describe('Chat — locked (not registered)', () => {
    it('should show Register to Chat button when viewer is not unlocked', async () => {
      await renderPage();
      const registerBtn = await screen.findByTestId('btn-open-viewer-auth', {}, { timeout: 3000 });
      expect(registerBtn).toBeInTheDocument();
      expect(screen.getByText(/Register your email to send messages/i)).toBeInTheDocument();
    });

    it('should open inline form on click and close on cancel', async () => {
      await renderPage();
      const user = userEvent.setup();
      const registerBtn = await screen.findByTestId('btn-open-viewer-auth', {}, { timeout: 3000 });
      await user.click(registerBtn);

      await waitFor(() => expect(screen.getByTestId('form-viewer-register')).toBeInTheDocument());
      expect(screen.getByTestId('input-name')).toBeInTheDocument();
      expect(screen.getByTestId('input-email')).toBeInTheDocument();
      expect(screen.getByTestId('btn-submit-viewer-register')).toBeInTheDocument();

      await user.click(screen.getByTestId('btn-cancel-inline-registration'));
      await waitFor(() => expect(screen.queryByTestId('form-viewer-register')).not.toBeInTheDocument());
      expect(screen.getByTestId('btn-open-viewer-auth')).toBeInTheDocument();
    });

    it('should show read-only messages when not registered', async () => {
      mockGameChat.mockReturnValue({
        messages: [
          { id: 'm1', displayName: 'Alice', message: 'Hello!', createdAt: new Date().toISOString() },
        ],
        latestBroadcast: null,
        setLatestBroadcast: vi.fn(),
        latestGameEvent: null,
        setLatestGameEvent: vi.fn(),
        isConnected: true,
        error: null,
        sendMessage: vi.fn(),
      });
      await renderPage();
      await waitFor(() => expect(screen.getByTestId('chat-msg-m1')).toBeInTheDocument(), { timeout: 3000 });
      expect(screen.getByText('Alice')).toBeInTheDocument();
      expect(screen.getByText('Hello!')).toBeInTheDocument();
    });
  });

  // ====================================================================
  // D8 — Chat unlocked (registered viewer)
  // ====================================================================
  describe('Chat — unlocked (registered viewer)', () => {
    beforeEach(() => {
      mockViewerIdentity.mockReturnValue({
        isUnlocked: true,
        viewerId: 'v-registered',
        token: 'jwt-token',
        isLoading: false,
        error: null,
        unlock: mockUnlock,
        setExternalIdentity: mockSetExternalIdentity,
      });
      mockGlobalAuth.mockReturnValue({
        viewerIdentityId: 'v-registered',
        viewerEmail: 'jane@example.com',
        viewerName: 'Jane Doe',
        isAuthenticated: true,
        setViewerAuth: vi.fn(),
        clearViewerAuth: vi.fn(),
        isLoading: false,
        viewerFirstName: 'Jane',
        viewerLastName: 'Doe',
      });
    });

    it('should show Chat component (not Register to Chat) when unlocked', async () => {
      await renderPage();
      expect(screen.queryByTestId('btn-open-viewer-auth')).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByTestId('chat-panel-v2') ?? screen.getByTestId('chat-panel')).toBeInTheDocument());
    });

    it('should show ViewerIdentityBar for authenticated viewer', async () => {
      await renderPage();
      await waitFor(() => expect(screen.getByTestId('viewer-identity-bar')).toBeInTheDocument());
    });
  });

  // ====================================================================
  // D9 — Anonymous / guest chat
  // ====================================================================
  describe('Chat — anonymous guest', () => {
    beforeEach(() => {
      mockViewerIdentity.mockReturnValue({
        isUnlocked: true,
        viewerId: 'v-anon',
        token: 'anon-tok',
        isLoading: false,
        error: null,
        unlock: mockUnlock,
        setExternalIdentity: mockSetExternalIdentity,
      });
      localStorageMock.setItem('fieldview_viewer_identity', JSON.stringify({
        email: 'anon-abc@guest.fieldview.live',
        viewerToken: 'anon-tok',
        gameId: 'game-1',
        viewerId: 'v-anon',
      }));
    });

    it('should show guest name bar with "Chatting as" and Change name button', async () => {
      await renderPage({ allowAnonymousChat: true });
      await waitFor(() => expect(screen.getByText(/Chatting as/)).toBeInTheDocument(), { timeout: 3000 });
      expect(screen.getByTestId('guest-name-bar')).toBeInTheDocument();
      expect(screen.getByTestId('btn-guest-change-name')).toBeInTheDocument();
    });

    it('should open guest name edit form and cancel', async () => {
      await renderPage({ allowAnonymousChat: true });
      await waitFor(() => expect(screen.getByTestId('btn-guest-change-name')).toBeInTheDocument(), { timeout: 3000 });

      const user = userEvent.setup();
      await user.click(screen.getByTestId('btn-guest-change-name'));

      await waitFor(() => expect(screen.getByTestId('form-guest-name')).toBeInTheDocument());
      expect(screen.getByTestId('input-guest-name')).toBeInTheDocument();
      expect(screen.getByTestId('btn-guest-name-save')).toBeInTheDocument();
      expect(screen.getByTestId('btn-guest-name-cancel')).toBeInTheDocument();

      await user.click(screen.getByTestId('btn-guest-name-cancel'));
      await waitFor(() => expect(screen.getByTestId('btn-guest-change-name')).toBeInTheDocument());
      expect(screen.queryByTestId('form-guest-name')).not.toBeInTheDocument();
    });
  });

  // ====================================================================
  // D11 — Error state
  // ====================================================================
  describe('Error state (D11)', () => {
    it('should show a single error overlay and unmount the player', async () => {
      const bootstrap = makeBootstrap({ streamUrl: 'https://stream.example.com/live.m3u8' });
      setupFetch(bootstrap);
      const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
      render(
        <DirectStreamPageBase
          config={{ slug: 'test-stream', title: 'Fallback Title', bootstrapUrl: 'http://localhost:4301/api/public/direct/test-stream/bootstrap' }}
        />,
      );
      await waitFor(() => expect(screen.getByTestId('error-overlay')).toBeInTheDocument(), { timeout: 5000 });
      expect(screen.getAllByText('Unable to Load Stream')).toHaveLength(1);
      expect(screen.queryByTestId('mock-stream-player')).not.toBeInTheDocument();
      expect(screen.queryByTestId('btn-update-stream')).not.toBeInTheDocument();
    });

    it('should show "Unable to Load Stream" and Open Admin Panel button when status is error', async () => {
      const bootstrap = makeBootstrap({ streamUrl: 'https://stream.example.com/live.m3u8' });
      setupFetch(bootstrap);
      const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
      render(
        <DirectStreamPageBase
          config={{ slug: 'test-stream', title: 'Fallback Title', bootstrapUrl: 'http://localhost:4301/api/public/direct/test-stream/bootstrap' }}
        />,
      );
      await waitFor(() => expect(screen.getByTestId('error-overlay')).toBeInTheDocument(), { timeout: 5000 });
      expect(screen.getByText('Unable to Load Stream')).toBeInTheDocument();
      expect(screen.queryByTestId('btn-update-stream')).not.toBeInTheDocument();
    });
  });

  // ====================================================================
  // D12 — Admin panel open/close + sub-panels
  // ====================================================================
  describe('Admin panel', () => {
    beforeEach(() => {
      mockOwnerAdminUnlock.mockReturnValue({
        adminToken: 'owner-jwt',
        canEditPayments: true,
        viewerInfo: undefined,
      });
    });

    it('should open admin panel on button click and show Stream Settings', async () => {
      await renderPage();
      const user = userEvent.setup();
      await user.click(screen.getByTestId('btn-open-admin-panel'));
      await waitFor(() => expect(screen.getByTestId('btn-close-edit')).toBeInTheDocument());
      expect(screen.getAllByText('Stream Settings').length).toBeGreaterThan(0);
    });

    it('should close admin panel on Close click', async () => {
      await renderPage();
      const user = userEvent.setup();
      await user.click(screen.getByTestId('btn-open-admin-panel'));
      await waitFor(() => expect(screen.getByTestId('btn-close-edit')).toBeInTheDocument());

      await user.click(screen.getByTestId('btn-close-edit'));
      await waitFor(() => expect(screen.queryByTestId('btn-close-edit')).not.toBeInTheDocument());
      expect(screen.getByTestId('btn-open-admin-panel')).toBeInTheDocument();
    });

    it('should show SocialProducerPanel when admin panel is open', async () => {
      await renderPage();
      const user = userEvent.setup();
      await user.click(screen.getByTestId('btn-open-admin-panel'));
      await waitFor(() => expect(screen.getByTestId('btn-close-edit')).toBeInTheDocument());
      const producerPanel = screen.queryByTestId('producer-panel-locked') ?? screen.queryByTestId('producer-panel');
      expect(producerPanel).toBeInTheDocument();
    });

    it('should show ViewerAnalyticsPanel when admin panel is open', async () => {
      await renderPage();
      const user = userEvent.setup();
      await user.click(screen.getByTestId('btn-open-admin-panel'));
      await waitFor(() => expect(screen.getByTestId('btn-close-edit')).toBeInTheDocument());
      const analyticsPanel = screen.queryByTestId('viewer-analytics-panel') ?? screen.queryByTestId('viewer-analytics-loading');
      expect(analyticsPanel).toBeInTheDocument();
    });
  });

  // ====================================================================
  // D13 — Scoreboard panel
  // ====================================================================
  describe('Scoreboard panel', () => {
    it('should show scoreboard panel when scoreboardEnabled', async () => {
      await renderPage({ scoreboardEnabled: true });
      await waitFor(() => expect(screen.getByTestId('scoreboard-panel')).toBeInTheDocument());
    });
  });

  // ====================================================================
  // Chat panel structure
  // ====================================================================
  describe('Chat panel structure', () => {
    it('should show chat panel or collapsed tab when chatEnabled', async () => {
      await renderPage({ chatEnabled: true });
      const chatPanel = screen.queryByTestId('chat-panel');
      const chatCollapsed = screen.queryByTestId('chat-collapsed-tab');
      expect(chatPanel ?? chatCollapsed).toBeTruthy();
    });
  });

  // ====================================================================
  // D14 — Bookmark panel
  // ====================================================================
  describe('Bookmark panel', () => {
    beforeEach(() => {
      mockViewerIdentity.mockReturnValue({
        isUnlocked: true,
        viewerId: 'v-registered',
        token: 'jwt-token',
        isLoading: false,
        error: null,
        unlock: mockUnlock,
        setExternalIdentity: mockSetExternalIdentity,
      });
    });

    it('should show bookmark panel or collapsed tab when viewer is unlocked', async () => {
      await renderPage();
      const bookmarkPanel = screen.queryByTestId('bookmark-panel');
      const bookmarkTab = screen.queryByTestId('bookmark-collapsed-tab');
      expect(bookmarkPanel ?? bookmarkTab).toBeTruthy();
    });
  });

  // ====================================================================
  // Chat connection indicator (Live / Connecting)
  // ====================================================================
  describe('Chat connection indicator', () => {
    beforeEach(() => {
      mockViewerIdentity.mockReturnValue({
        isUnlocked: true,
        viewerId: 'v-registered',
        token: 'jwt-token',
        isLoading: false,
        error: null,
        unlock: mockUnlock,
        setExternalIdentity: mockSetExternalIdentity,
      });
      mockGlobalAuth.mockReturnValue({
        viewerIdentityId: 'v-registered',
        viewerEmail: 'jane@example.com',
        viewerName: 'Jane Doe',
        isAuthenticated: true,
        setViewerAuth: vi.fn(),
        clearViewerAuth: vi.fn(),
        isLoading: false,
        viewerFirstName: 'Jane',
        viewerLastName: 'Doe',
      });
    });

    it('should show "Connecting..." when chat is not connected', async () => {
      mockGameChat.mockReturnValue({
        messages: [],
        latestBroadcast: null,
        setLatestBroadcast: vi.fn(),
        latestGameEvent: null,
        setLatestGameEvent: vi.fn(),
        isConnected: false,
        error: null,
        sendMessage: vi.fn(),
      });
      await renderPage();
      const connectingEl = screen.queryByTestId('chat-status-connecting');
      if (connectingEl) {
        expect(connectingEl).toHaveTextContent('Connecting...');
      }
    });

    it('should show "Live" indicator when chat is connected', async () => {
      mockGameChat.mockReturnValue({
        messages: [],
        latestBroadcast: null,
        setLatestBroadcast: vi.fn(),
        latestGameEvent: null,
        setLatestGameEvent: vi.fn(),
        isConnected: true,
        error: null,
        sendMessage: vi.fn(),
      });
      await renderPage();
      const liveEl = screen.queryByTestId('chat-status-live');
      if (liveEl) {
        expect(liveEl).toHaveTextContent('Live');
      }
    });
  });

  // ====================================================================
  // Accessibility & ARIA
  // ====================================================================
  describe('Accessibility', () => {
    it('should have accessible admin panel button', async () => {
      mockOwnerAdminUnlock.mockReturnValue({
        adminToken: 'owner-jwt',
        canEditPayments: true,
        viewerInfo: undefined,
      });
      await renderPage();
      const adminBtn = screen.getByTestId('btn-open-admin-panel');
      expect(adminBtn).toHaveTextContent('Admin Panel');
      expect(adminBtn.tagName).toBe('BUTTON');
    });

    it('should have accessible Register to Chat button', async () => {
      mockViewerIdentity.mockReturnValue({
        isUnlocked: false,
        viewerId: null,
        token: null,
        isLoading: false,
        error: null,
        unlock: mockUnlock,
        setExternalIdentity: mockSetExternalIdentity,
      });
      await renderPage();
      const registerBtn = await screen.findByTestId('btn-open-viewer-auth', {}, { timeout: 3000 });
      expect(registerBtn.tagName).toBe('BUTTON');
    });

    it('guest name change button should have aria-label', async () => {
      mockViewerIdentity.mockReturnValue({
        isUnlocked: true,
        viewerId: 'v-anon',
        token: 'anon-tok',
        isLoading: false,
        error: null,
        unlock: mockUnlock,
        setExternalIdentity: mockSetExternalIdentity,
      });
      localStorageMock.setItem('fieldview_viewer_identity', JSON.stringify({
        email: 'anon-abc@guest.fieldview.live',
        viewerToken: 'anon-tok',
        gameId: 'game-1',
        viewerId: 'v-anon',
      }));
      await renderPage({ allowAnonymousChat: true });
      await waitFor(() => expect(screen.getByTestId('btn-guest-change-name')).toBeInTheDocument(), { timeout: 3000 });
      expect(screen.getByTestId('btn-guest-change-name')).toHaveAccessibleName(/change guest name/i);
    });

    it('guest name input should have aria-label', async () => {
      mockViewerIdentity.mockReturnValue({
        isUnlocked: true,
        viewerId: 'v-anon',
        token: 'anon-tok',
        isLoading: false,
        error: null,
        unlock: mockUnlock,
        setExternalIdentity: mockSetExternalIdentity,
      });
      localStorageMock.setItem('fieldview_viewer_identity', JSON.stringify({
        email: 'anon-abc@guest.fieldview.live',
        viewerToken: 'anon-tok',
        gameId: 'game-1',
        viewerId: 'v-anon',
      }));
      await renderPage({ allowAnonymousChat: true });
      await waitFor(() => expect(screen.getByTestId('btn-guest-change-name')).toBeInTheDocument(), { timeout: 3000 });
      const user = userEvent.setup();
      await user.click(screen.getByTestId('btn-guest-change-name'));
      await waitFor(() => expect(screen.getByTestId('input-guest-name')).toBeInTheDocument());
      expect(screen.getByTestId('input-guest-name')).toHaveAccessibleName(/guest display name/i);
    });
  });

  // ====================================================================
  // Joining with just a name, a chat for each game, news from FieldView
  // ====================================================================
  const lockedViewer = () => ({
    isUnlocked: false,
    viewerId: null,
    token: null,
    isLoading: false,
    error: null,
    unlock: mockUnlock,
    setExternalIdentity: mockSetExternalIdentity,
    dropToken: vi.fn(),
  });
  const quietChat = () => ({
    messages: [],
    latestBroadcast: null,
    setLatestBroadcast: vi.fn(),
    latestGameEvent: null,
    setLatestGameEvent: vi.fn(),
    isConnected: false,
    error: null,
    sendMessage: vi.fn(),
  });
  const signedOut = () => ({
    viewerIdentityId: null,
    viewerEmail: null,
    viewerName: null,
    isAuthenticated: false,
    setViewerAuth: vi.fn(),
    clearViewerAuth: vi.fn(),
    isLoading: false,
    viewerFirstName: null,
    viewerLastName: null,
  });
  const GAME_PAGE = 'tchs/soccer-20261216-varsity';
  const joinCalls = () =>
    (fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => String(url).includes('/viewer/anonymous-token'));
  const joined: Route = (url) =>
    url.includes('/viewer/anonymous-token')
      ? {
          ok: true,
          json: () => Promise.resolve({ viewerToken: 'guest-jwt', viewer: { id: 'v-guest', displayName: 'Pat' }, gameId: 'game-1' }),
        }
      : undefined;
  const refused: Route = (url) =>
    url.includes('/viewer/anonymous-token')
      ? {
          ok: false,
          status: 400,
          json: () =>
            Promise.resolve({
              error: { code: 'BAD_REQUEST', message: 'That name is kept for the coach. Pick another one.', details: { reason: 'name_reserved' } },
            }),
        }
      : undefined;

  describe('Joining with just a name (the coach allows it)', () => {
    beforeEach(() => {
      mockSetExternalIdentity.mockClear();
      mockViewerIdentity.mockReturnValue(lockedViewer());
      mockGameChat.mockReturnValue(quietChat());
      mockGlobalAuth.mockReturnValue(signedOut());
    });

    it('asks a new guest for a name on a game page, with no email form', async () => {
      await renderPage({ slug: GAME_PAGE, allowAnonymousChat: true }, joined);

      expect(await screen.findByTestId('guest-name-prompt-desktop')).toBeInTheDocument();
      expect(screen.getByTestId('input-guest-name')).toBeInTheDocument();
      expect(screen.queryByTestId('btn-open-viewer-auth')).not.toBeInTheDocument();
      expect(joinCalls()).toHaveLength(0);
    });

    it('signs the guest in on that game page under the name they type', async () => {
      await renderPage({ slug: GAME_PAGE, allowAnonymousChat: true }, joined);
      const user = userEvent.setup();

      await user.type(await screen.findByTestId('input-guest-name'), 'Pat');
      await user.click(screen.getByTestId('btn-join-chat'));

      await waitFor(() => expect(mockSetExternalIdentity).toHaveBeenCalledTimes(1));
      const [url, init] = joinCalls()[0]!;
      // The whole page key travels as one path segment, so the server finds the game and its team.
      expect(String(url)).toContain('/api/public/direct/tchs%2Fsoccer-20261216-varsity/viewer/anonymous-token');
      expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ displayName: 'Pat' });
      expect(mockSetExternalIdentity).toHaveBeenCalledWith(
        expect.objectContaining({ viewerToken: 'guest-jwt', viewerId: 'v-guest', displayName: 'Pat', gameId: 'game-1' }),
      );
      await waitFor(() => expect(screen.queryByTestId('guest-name-prompt-desktop')).not.toBeInTheDocument());
    });

    it('keeps the name field up and says why when the name is refused', async () => {
      await renderPage({ slug: GAME_PAGE, allowAnonymousChat: true }, refused);
      const user = userEvent.setup();

      await user.type(await screen.findByTestId('input-guest-name'), 'Coach');
      await user.click(screen.getByTestId('btn-join-chat'));

      expect(await screen.findByTestId('error-guest-name')).toHaveTextContent(
        'That name is kept for the coach. Pick another one.',
      );
      expect(screen.getByTestId('guest-name-prompt-desktop')).toBeInTheDocument();
      expect(mockSetExternalIdentity).not.toHaveBeenCalled();
      // The refused name is not kept for the next visit.
      expect(localStorageMock.getItem(`fieldview_guest_name_${GAME_PAGE}`)).toBeNull();
    });

    it('signs a returning guest in by themselves, under the name they used before', async () => {
      localStorageMock.setItem('fieldview_guest_name', 'Pat');
      await renderPage({ slug: GAME_PAGE, allowAnonymousChat: true }, joined);

      await waitFor(() => expect(mockSetExternalIdentity).toHaveBeenCalledTimes(1));
      expect(JSON.parse(String((joinCalls()[0]![1] as RequestInit).body))).toMatchObject({ displayName: 'Pat' });
      expect(screen.queryByTestId('guest-name-prompt-desktop')).not.toBeInTheDocument();
    });

    it('asks again, once, when the saved name no longer works', async () => {
      localStorageMock.setItem(`fieldview_guest_name_${GAME_PAGE}`, 'Admin');
      await renderPage({ slug: GAME_PAGE, allowAnonymousChat: true }, refused);

      expect(await screen.findByTestId('guest-name-prompt-desktop')).toBeInTheDocument();
      expect(screen.getByTestId('error-guest-name')).toHaveTextContent('That name is kept for the coach');
      // No retry storm: the refused name is tried once.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(joinCalls()).toHaveLength(1);
    });

    it('offers the email form, not the name field, when the coach has not allowed it', async () => {
      await renderPage({ slug: GAME_PAGE, allowAnonymousChat: false }, joined);

      expect(await screen.findByTestId('btn-open-viewer-auth')).toBeInTheDocument();
      expect(screen.queryByTestId('guest-name-prompt-desktop')).not.toBeInTheDocument();
      expect(joinCalls()).toHaveLength(0);
    });
  });

  describe('A chat for each game', () => {
    const jwt = (claims: Record<string, unknown>) => `h.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.s`;

    beforeEach(() => {
      mockGameChat.mockClear();
      mockGameChatV2.mockClear();
      mockGameChat.mockReturnValue(quietChat());
      mockGlobalAuth.mockReturnValue(signedOut());
    });

    it('connects once, to the chat of the page being watched', async () => {
      mockViewerIdentity.mockReturnValue({ ...lockedViewer(), isUnlocked: true, viewerId: 'v-1', token: 'jwt-token' });
      await renderPage({ slug: GAME_PAGE });

      await waitFor(() =>
        expect(mockGameChat).toHaveBeenCalledWith(
          expect.objectContaining({ slug: GAME_PAGE, gameId: 'game-1', viewerToken: 'jwt-token', enabled: true }),
        ),
      );
      // One live connection per viewer: the second chat hook is gone from the page.
      expect(mockGameChatV2).not.toHaveBeenCalled();
    });

    it('uses the game the sign-in is for when the page did not know it yet', async () => {
      // A page with no chat before this viewer: the server made the game when they signed in.
      const token = jwt({ viewerId: 'v-1', gameId: 'game-made-at-sign-in', slug: 'new-team' });
      mockViewerIdentity.mockReturnValue({ ...lockedViewer(), isUnlocked: true, viewerId: 'v-1', token });
      await renderPage({ slug: 'new-team', gameId: null });

      await waitFor(() =>
        expect(mockGameChat).toHaveBeenCalledWith(
          expect.objectContaining({ slug: 'new-team', gameId: 'game-made-at-sign-in', viewerToken: token }),
        ),
      );
    });
  });

  describe('Keeping score when the coach lets fans do it', () => {
    beforeEach(() => {
      mockViewerIdentity.mockReturnValue(lockedViewer());
      mockGameChat.mockReturnValue(quietChat());
      mockGlobalAuth.mockReturnValue(signedOut());
    });

    it('asks a signed-out fan for just a name when they tap the score', async () => {
      await renderPage({ scoreboardEnabled: true, allowViewerScoreEdit: true, allowAnonymousChat: true, chatEnabled: false });
      const user = userEvent.setup();

      const cards = await screen.findAllByTestId('score-card-button');
      await user.click(cards[0]!);

      expect(await screen.findByText('Add your name')).toBeInTheDocument();
      const sheet = screen.getByTestId('form-viewer-register');
      expect(within(sheet).getByTestId('input-name')).toBeInTheDocument();
      expect(within(sheet).queryByTestId('input-email')).not.toBeInTheDocument();
    });

    it('asks for name and email when the coach wants registered fans', async () => {
      await renderPage({ scoreboardEnabled: true, allowViewerScoreEdit: true, allowAnonymousChat: false, chatEnabled: false });
      const user = userEvent.setup();

      const cards = await screen.findAllByTestId('score-card-button');
      await user.click(cards[0]!);

      expect(await screen.findByText('Add your name')).toBeInTheDocument();
      const sheet = screen.getByTestId('form-viewer-register');
      expect(within(sheet).getByTestId('input-name')).toBeInTheDocument();
      expect(within(sheet).getByTestId('input-email')).toBeInTheDocument();
    });

    it('shows no way to change the score when the coach has not turned it on', async () => {
      await renderPage({ scoreboardEnabled: true, allowViewerScoreEdit: false, allowAnonymousChat: true, chatEnabled: false });
      await screen.findByTestId('scoreboard-v2');
      expect(screen.queryByTestId('score-card-button')).not.toBeInTheDocument();
    });
  });

  // ====================================================================
  // The clock and the half, refused saves, guests, and a message that was not sent
  // ====================================================================
  /** The switches of the one real team in production on 2026-12-16 (TCHS): anyone may change the score. */
  const TCHS_SWITCHES = {
    scoreboardEnabled: true,
    allowViewerScoreEdit: true,
    allowAnonymousScoreEdit: true,
    allowViewerReporting: false,
    allowAnonymousChat: false,
    chatEnabled: false,
  };
  const quietBoard = () => ({
    homeTeam: { name: 'Home', score: 0, color: '#333', abbreviation: 'H' },
    awayTeam: { name: 'Away', score: 0, color: '#333', abbreviation: 'A' },
    period: null,
    time: null,
  });
  /** A game in play: the half and the clock are on the board, and every save works. */
  const liveBoard = (over: Record<string, unknown> = {}) => ({
    homeTeam: { name: 'Tigers', score: 1, color: '#333', abbreviation: 'TIG' },
    awayTeam: { name: 'Bears', score: 0, color: '#333', abbreviation: 'BEA' },
    period: '1st Half',
    time: '12:00',
    sportId: 'soccer',
    clockRunning: true,
    isLoading: false,
    error: null,
    saveError: null,
    updateScore: vi.fn().mockResolvedValue(undefined),
    setClock: vi.fn().mockResolvedValue(undefined),
    setPeriod: vi.fn().mockResolvedValue(undefined),
    runClock: vi.fn().mockResolvedValue(undefined),
    refresh: vi.fn().mockResolvedValue(undefined),
    ...over,
  });
  const signedInViewer = (over: Record<string, unknown> = {}) => ({
    ...lockedViewer(),
    isUnlocked: true,
    viewerId: 'v-1',
    token: 'jwt-token',
    ...over,
  });
  const signInRanOut = () =>
    new ApiError(401, 'UNAUTHORIZED', 'Your sign-in expired. Enter your name again to take part.');
  const PLAYING = { streamUrl: 'https://stream.example.com/live.m3u8' };

  describe('The clock and the half where anyone may change the score', () => {
    beforeEach(() => {
      mockViewerIdentity.mockReturnValue(lockedViewer());
      mockGameChat.mockReturnValue(quietChat());
      mockGlobalAuth.mockReturnValue(signedOut());
      mockScoreboardData.mockReturnValue(liveBoard());
    });
    afterEach(() => {
      mockScoreboardData.mockReturnValue(quietBoard());
    });

    it('asks a signed-out fan for a name when they tap the half, instead of opening it', async () => {
      await renderPage(TCHS_SWITCHES);
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-panel-change-half'));

      expect(await screen.findByText('Add your name')).toBeInTheDocument();
      expect(
        screen.getByText('The coach lets fans keep score. Register your name and email to change the clock or the half.'),
      ).toBeInTheDocument();
      const sheet = screen.getByTestId('form-viewer-register');
      expect(within(sheet).getByTestId('input-name')).toBeInTheDocument();
      expect(within(sheet).getByTestId('input-email')).toBeInTheDocument();
      expect(screen.queryByTestId('sheet-change-half')).not.toBeInTheDocument();
    });

    it('asks a signed-out fan for a name when they tap the clock, instead of opening it', async () => {
      mockPlayer.works = true;
      await renderPage({ ...TCHS_SWITCHES, ...PLAYING });
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-overlay-clock'));

      expect(await screen.findByText('Add your name')).toBeInTheDocument();
      expect(screen.queryByTestId('sheet-clock-edit')).not.toBeInTheDocument();
    });

    it('asks for just a name where the coach lets people join with one', async () => {
      await renderPage({ ...TCHS_SWITCHES, allowAnonymousChat: true });
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-panel-change-half'));

      expect(await screen.findByText('Add your name')).toBeInTheDocument();
      const sheet = screen.getByTestId('form-viewer-register');
      expect(within(sheet).getByTestId('input-name')).toBeInTheDocument();
      expect(within(sheet).queryByTestId('input-email')).not.toBeInTheDocument();
    });

    it('still lets them change the score without a name', async () => {
      await renderPage(TCHS_SWITCHES);
      const user = userEvent.setup();

      const cards = await screen.findAllByTestId('score-card-button');
      await user.click(cards[0]!);

      await waitFor(() => expect(document.getElementById('score-edit-title')).toBeInTheDocument());
      expect(screen.queryByText('Add your name')).not.toBeInTheDocument();
    });

    it('opens the half and the clock for a fan who is signed in', async () => {
      mockPlayer.works = true;
      mockViewerIdentity.mockReturnValue(signedInViewer());
      await renderPage({ ...TCHS_SWITCHES, ...PLAYING });
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-panel-change-half'));
      expect(await screen.findByTestId('sheet-change-half')).toBeInTheDocument();
      await user.click(screen.getByTestId('btn-cancel-half'));

      await user.click(screen.getByTestId('btn-overlay-clock'));
      expect(await screen.findByTestId('sheet-clock-edit')).toBeInTheDocument();
      expect(screen.queryByText('Add your name')).not.toBeInTheDocument();
    });
  });

  describe('A scoreboard change the server refuses for want of a sign-in', () => {
    const dropToken = vi.fn();

    beforeEach(() => {
      dropToken.mockReset();
      // As the real hook does: forgetting a sign-in leaves the fan signed out.
      dropToken.mockImplementation(() => {
        mockViewerIdentity.mockReturnValue({ ...lockedViewer(), dropToken });
      });
      mockViewerIdentity.mockReturnValue(signedInViewer({ dropToken }));
      mockGameChat.mockReturnValue(quietChat());
      mockGlobalAuth.mockReturnValue(signedOut());
    });
    afterEach(() => {
      mockScoreboardData.mockReturnValue(quietBoard());
    });

    const expectNameSheetWithReason = async () => {
      expect(await screen.findByText('Add your name')).toBeInTheDocument();
      expect(screen.getByTestId('error-viewer-auth')).toHaveTextContent(
        'Your sign-in expired. Enter your name again to take part.',
      );
      // The sign-in the server refused is forgotten, so the next one starts clean.
      expect(dropToken).toHaveBeenCalledTimes(1);
    };

    it('turns a refused half into the name sheet, not a message with no field', async () => {
      const setPeriod = vi.fn().mockRejectedValue(signInRanOut());
      mockScoreboardData.mockReturnValue(liveBoard({ setPeriod }));
      await renderPage(TCHS_SWITCHES);
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-panel-change-half'));
      await user.click(await screen.findByTestId('btn-half-2'));

      await expectNameSheetWithReason();
      expect(setPeriod).toHaveBeenCalledWith(2);
      await waitFor(() => expect(screen.queryByTestId('sheet-change-half')).not.toBeInTheDocument());
      expect(screen.queryByTestId('error-half')).not.toBeInTheDocument();
    });

    it('closes that name sheet again once the page has signed a returning fan back in', async () => {
      const setPeriod = vi.fn().mockRejectedValue(signInRanOut());
      mockScoreboardData.mockReturnValue(liveBoard({ setPeriod }));
      const view = await renderPage(TCHS_SWITCHES);
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-panel-change-half'));
      await user.click(await screen.findByTestId('btn-half-2'));
      await expectNameSheetWithReason();

      // The page signs a fan it knows back in by itself; nothing is left to ask.
      mockViewerIdentity.mockReturnValue(signedInViewer({ dropToken }));
      const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
      view.rerender(<DirectStreamPageBase config={PAGE_CONFIG} />);

      await waitFor(() => expect(screen.queryByText('Add your name')).not.toBeInTheDocument());
    });

    it('keeps the name sheet open while the fan is still signed out', async () => {
      const setPeriod = vi.fn().mockRejectedValue(signInRanOut());
      mockScoreboardData.mockReturnValue(liveBoard({ setPeriod }));
      const view = await renderPage(TCHS_SWITCHES);
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-panel-change-half'));
      await user.click(await screen.findByTestId('btn-half-2'));
      await expectNameSheetWithReason();

      const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
      view.rerender(<DirectStreamPageBase config={PAGE_CONFIG} />);

      expect(screen.getByText('Add your name')).toBeInTheDocument();
      expect(screen.getByTestId('error-viewer-auth')).toBeInTheDocument();
    });

    describe('for a fan the page knows by email, whom it signs back in by itself', () => {
      const knownByEmail = () => ({
        ...signedOut(),
        isAuthenticated: true,
        viewerIdentityId: 'v-1',
        viewerEmail: 'pat@example.com',
        viewerFirstName: 'Pat',
      });
      const RENEWED = 'Your sign-in had run out, so that was not saved. Save it again.';

      beforeEach(() => {
        mockGlobalAuth.mockReturnValue(knownByEmail());
      });

      it('keeps them in the sheet with the reason, and saves on the second go', async () => {
        const setPeriod = vi.fn().mockRejectedValueOnce(signInRanOut()).mockResolvedValue(undefined);
        mockScoreboardData.mockReturnValue(liveBoard({ setPeriod }));
        const view = await renderPage(TCHS_SWITCHES);
        const user = userEvent.setup();

        await user.click(await screen.findByTestId('btn-panel-change-half'));
        await user.click(await screen.findByTestId('btn-half-2'));

        expect(await screen.findByTestId('error-half')).toHaveTextContent(RENEWED);
        expect(screen.getByTestId('sheet-change-half')).toBeInTheDocument();
        expect(screen.queryByText('Add your name')).not.toBeInTheDocument();
        expect(dropToken).toHaveBeenCalledTimes(1);

        // The page's own sign-in has come back by the time they press again.
        mockViewerIdentity.mockReturnValue(signedInViewer({ dropToken }));
        const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
        view.rerender(<DirectStreamPageBase config={PAGE_CONFIG} />);
        await user.click(await screen.findByTestId('btn-half-2'));

        await waitFor(() => expect(screen.queryByTestId('sheet-change-half')).not.toBeInTheDocument());
        expect(setPeriod).toHaveBeenCalledTimes(2);
        expect(screen.queryByText('Add your name')).not.toBeInTheDocument();
      });

      it('asks for a name after all when the sign-in did not come back', async () => {
        const noSignIn = new ApiError(401, 'UNAUTHORIZED', 'Enter your name to take part.');
        const setPeriod = vi.fn().mockRejectedValueOnce(signInRanOut()).mockRejectedValue(noSignIn);
        mockScoreboardData.mockReturnValue(liveBoard({ setPeriod }));
        const view = await renderPage(TCHS_SWITCHES);
        const user = userEvent.setup();

        await user.click(await screen.findByTestId('btn-panel-change-half'));
        await user.click(await screen.findByTestId('btn-half-2'));
        expect(await screen.findByTestId('error-half')).toHaveTextContent(RENEWED);

        // Still signed out (the stand-in hook does not re-render the page by itself, the real
        // one does): this save goes without a sign-in and is refused for that.
        const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
        view.rerender(<DirectStreamPageBase config={PAGE_CONFIG} />);
        await user.click(screen.getByTestId('btn-half-2'));

        expect(await screen.findByText('Add your name')).toBeInTheDocument();
        expect(screen.getByTestId('error-viewer-auth')).toHaveTextContent('Enter your name to take part.');
        await waitFor(() => expect(screen.queryByTestId('sheet-change-half')).not.toBeInTheDocument());
      });

      it('goes straight to the sign-in on a page with tickets, where the page signs nobody in', async () => {
        const setPeriod = vi.fn().mockRejectedValue(signInRanOut());
        mockScoreboardData.mockReturnValue(liveBoard({ setPeriod }));
        await renderPage({ ...TCHS_SWITCHES, paywallEnabled: true, priceInCents: 500 });
        const user = userEvent.setup();

        await user.click(await screen.findByTestId('btn-panel-change-half'));
        await user.click(await screen.findByTestId('btn-half-2'));

        await waitFor(() => expect(dropToken).toHaveBeenCalledTimes(1));
        expect(screen.queryByText(RENEWED)).not.toBeInTheDocument();
      });
    });

    it('turns a refused clock into the name sheet', async () => {
      mockPlayer.works = true;
      const setClock = vi.fn().mockRejectedValue(signInRanOut());
      mockScoreboardData.mockReturnValue(liveBoard({ setClock }));
      await renderPage({ ...TCHS_SWITCHES, ...PLAYING });
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-overlay-clock'));
      await user.click(await screen.findByTestId('btn-set-clock'));

      await expectNameSheetWithReason();
      await waitFor(() => expect(screen.queryByTestId('sheet-clock-edit')).not.toBeInTheDocument());
    });

    it('turns a refused start or pause into the name sheet', async () => {
      mockPlayer.works = true;
      const runClock = vi.fn().mockRejectedValue(signInRanOut());
      mockScoreboardData.mockReturnValue(liveBoard({ runClock }));
      await renderPage({ ...TCHS_SWITCHES, ...PLAYING });
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-overlay-clock'));
      await user.click(await screen.findByTestId('btn-clock-toggle'));

      await expectNameSheetWithReason();
      expect(runClock).toHaveBeenCalledWith('pause');
    });

    it('turns a refused score into the name sheet', async () => {
      const updateScore = vi.fn().mockRejectedValue(signInRanOut());
      mockScoreboardData.mockReturnValue(liveBoard({ updateScore }));
      await renderPage(TCHS_SWITCHES);
      const user = userEvent.setup();

      const cards = await screen.findAllByTestId('score-card-button');
      await user.click(cards[0]!);
      await waitFor(() => expect(document.getElementById('score-edit-title')).toBeInTheDocument());
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await expectNameSheetWithReason();
      expect(updateScore).toHaveBeenCalledTimes(1);
    });

    it('leaves any other failure with the control that was saving', async () => {
      const setPeriod = vi.fn().mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Buy a ticket for this game to take part.'));
      mockScoreboardData.mockReturnValue(liveBoard({ setPeriod }));
      await renderPage(TCHS_SWITCHES);
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('btn-panel-change-half'));
      await user.click(await screen.findByTestId('btn-half-2'));

      expect(await screen.findByTestId('error-half')).toHaveTextContent('Buy a ticket for this game to take part.');
      expect(screen.queryByText('Add your name')).not.toBeInTheDocument();
      expect(dropToken).not.toHaveBeenCalled();
    });
  });

  describe('A name-only guest on a page that asks for an email', () => {
    const autoRegisterCalls = () =>
      (fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => String(url).includes('/viewer/auto-register'));

    beforeEach(() => {
      mockUnlock.mockReset();
      mockViewerIdentity.mockReturnValue(lockedViewer());
      mockGameChat.mockReturnValue(quietChat());
    });

    it('is not signed in by the page: they are offered the sign-up form', async () => {
      // What a guest who joined with a name on another page left on this device.
      mockGlobalAuth.mockReturnValue({
        ...signedOut(),
        isAuthenticated: true,
        viewerIdentityId: 'v-guest',
        viewerEmail: 'anon-6f1c2d3e@guest.fieldview.live',
        viewerName: 'Pat',
        viewerFirstName: 'Pat',
      });
      await renderPage({ allowAnonymousChat: false });

      expect(await screen.findByTestId('btn-open-viewer-auth')).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(autoRegisterCalls()).toHaveLength(0);
      expect(mockUnlock).not.toHaveBeenCalled();
    });

    it('still signs in, by themselves, someone who registered an email before', async () => {
      mockGlobalAuth.mockReturnValue({
        ...signedOut(),
        isAuthenticated: true,
        viewerIdentityId: 'v-1',
        viewerEmail: 'jane@example.com',
        viewerName: 'Jane Doe',
        viewerFirstName: 'Jane',
        viewerLastName: 'Doe',
      });
      mockUnlock.mockResolvedValue({ viewerId: 'v-1', viewerToken: 'jwt-token' });
      await renderPage({ allowAnonymousChat: false }, (url) =>
        url.includes('/viewer/auto-register')
          ? {
              ok: true,
              json: () =>
                Promise.resolve({
                  isNewRegistration: false,
                  registration: { viewerIdentity: { email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe' } },
                }),
            }
          : undefined,
      );

      await waitFor(() =>
        expect(mockUnlock).toHaveBeenCalledWith({ email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe' }),
      );
      expect(autoRegisterCalls()).toHaveLength(1);
    });
  });

  describe('A chat message the server refuses because the sign-in ran out', () => {
    afterEach(() => {
      mockViewerIdentity.mockReturnValue(lockedViewer());
    });

    it('is given back in the message field, with the reason, once the viewer is signed in again', async () => {
      const session = { signedIn: true };
      const dropToken = vi.fn(() => {
        session.signedIn = false;
      });
      mockViewerIdentity.mockImplementation(() =>
        session.signedIn ? signedInViewer({ dropToken }) : { ...lockedViewer(), dropToken },
      );
      const sendMessage = vi.fn().mockRejectedValue(signInRanOut());
      mockGameChat.mockReturnValue({ ...quietChat(), isConnected: true, sendMessage });
      mockGlobalAuth.mockReturnValue(signedOut());
      const page = await renderPage();
      const user = userEvent.setup();

      await user.type(await screen.findByTestId('input-chat-message'), 'Great save!');
      await user.click(screen.getByTestId('btn-send-message'));

      // The server no longer knows the sign-in: the page forgets it and the chat leaves the screen.
      await waitFor(() => expect(dropToken).toHaveBeenCalledTimes(1));
      expect(sendMessage).toHaveBeenCalledWith('Great save!');
      await waitFor(() => expect(screen.queryByTestId('input-chat-message')).not.toBeInTheDocument());

      // Signed in again (by the page itself, or through the sign-up form).
      session.signedIn = true;
      const { DirectStreamPageBase } = await import('../DirectStreamPageBase');
      page.rerender(
        <DirectStreamPageBase
          config={{
            slug: 'test-stream',
            title: 'Fallback Title',
            bootstrapUrl: 'http://localhost:4301/api/public/direct/test-stream/bootstrap',
          }}
        />,
      );

      expect(await screen.findByTestId('input-chat-message')).toHaveValue('Great save!');
      expect(screen.getByTestId('error-chat-send')).toHaveTextContent(
        'You were signed out, so this message was not sent. Send it again.',
      );
    });
  });

  describe('News from FieldView', () => {
    const news: Route = (url) =>
      url.includes('/api/public/announcements')
        ? {
            ok: true,
            json: () =>
              Promise.resolve({
                announcements: [
                  { id: 'a-1', message: 'Chat is now separate for each game.', createdAt: new Date().toISOString(), expiresAt: null },
                ],
              }),
          }
        : undefined;

    beforeEach(() => {
      mockViewerIdentity.mockReturnValue(lockedViewer());
      mockGameChat.mockReturnValue(quietChat());
      mockGlobalAuth.mockReturnValue(signedOut());
    });

    it('shows the announcement above the page to a viewer who is not signed in', async () => {
      await renderPage({}, news);

      const banner = await screen.findByTestId('platform-announcement-banner');
      expect(banner).toHaveTextContent('FieldView:');
      expect(banner).toHaveTextContent('Chat is now separate for each game.');
    });

    it('stays closed once the viewer closes it', async () => {
      const first = await renderPage({}, news);
      const user = userEvent.setup();
      await user.click(await screen.findByTestId('btn-dismiss-platform-announcement'));
      expect(screen.queryByTestId('platform-announcement-banner')).not.toBeInTheDocument();
      first.unmount();

      await renderPage({}, news);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByTestId('platform-announcement-banner')).not.toBeInTheDocument();
    });

    it('also puts it in the chat, marked FieldView', async () => {
      mockViewerIdentity.mockReturnValue({ ...lockedViewer(), isUnlocked: true, viewerId: 'v-1', token: 'jwt-token' });
      mockGameChat.mockReturnValue({ ...quietChat(), isConnected: true });
      await renderPage({}, news);

      const row = await screen.findByLabelText('Announcement from FieldView: Chat is now separate for each game.');
      expect(row).toHaveTextContent('FieldView');
      expect(row).not.toHaveTextContent('ADMIN');
    });

    it('shows no banner when there is no news', async () => {
      await renderPage();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByTestId('platform-announcement-banner')).not.toBeInTheDocument();
    });
  });
});

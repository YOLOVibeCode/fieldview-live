'use client';

/**
 * DirectStreamPageBase - Reusable Direct Stream Page Model
 * 
 * Base component that all direct stream pages inherit from.
 * Follows ISP (Interface Segregation Principle) and DRY.
 * 
 * Features:
 * - HLS video player with error recovery
 * - Admin stream URL management
 * - Real-time chat integration
 * - Fullscreen + keyboard shortcuts
 * - Responsive layout (desktop sidebar, mobile stack)
 * - Configurable theming and branding
 */

import { useEffect, useRef, useState, useMemo, useCallback, type ReactNode } from 'react';
import { type MediaPlayerInstance } from '@vidstack/react';
import { X } from 'lucide-react';
import { useGameChat } from '@/hooks/useGameChat';
import { useChatV2Adapter } from '@/hooks/useGameChatV2';
import { useViewerIdentity } from '@/hooks/useViewerIdentity';
import { viewerTokenGameId } from '@/lib/viewer-token';
import { useGlobalViewerAuth } from '@/hooks/useGlobalViewerAuth';
import {
  accessHeaders,
  captureAccessToken,
  clearAccessToken,
  getAccessToken,
  streamKeyFromBootstrapUrl,
} from '@/lib/paywall-access';
import type { SeasonPassOffer } from '@/lib/season-pass';
import { useCollapsiblePanel } from '@/hooks/useCollapsiblePanel';
import { usePaywall } from '@/hooks/usePaywall';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { errorStatus, getParticipationMessage } from '@/lib/error-messages';
import { forgetGuestName, guestEmail, isGuestEmail, savedGuestName, saveGuestName } from '@/lib/guest-name';
import { scorekeepingAccess } from '@/lib/scorekeeping-access';
import type { ChatMessage } from '@/hooks/useGameChat';
import { hashSlugSync } from '@/lib/hashSlug';
import { ErrorBanner } from '@/components/v2/ErrorBanner';
import { InlineError } from '@/components/v2/InlineError';
// Legacy components (needed for Admin Panel)
import { AdminPanel } from '@/components/AdminPanel';
import { SocialProducerPanel } from '@/components/SocialProducerPanel';
import { ViewerAnalyticsPanel } from '@/components/ViewerAnalyticsPanel';
import { PaywallModal } from '@/components/PaywallModal';
// v2 Components
import { StreamPlayer } from '@/components/v2/video/StreamPlayer';
import { SeekHoldHint } from '@/components/v2/video/SeekHoldHint';
import { useFullscreen } from '@/hooks/v2/useFullscreen';
import { Chat, ReportEventSheet } from '@/components/v2/chat';
import { AdminBroadcast } from '@/components/v2/chat/AdminBroadcast';
import { GameEventToast } from '@/components/v2/chat/GameEventToast';
import { ScoreAlertsOptIn } from '@/components/v2/chat/ScoreAlertsOptIn';
import { confirmGameEvent, reportGameEvent, resolveGameEvent } from '@/lib/api/gameEvents';
import { ClockEditSheet, EdgeScoreTab, HalfEditSheet, MiniScoreOverlay, Scoreboard, ScoreboardChangeList, toOverlayPendingEvent } from '@/components/v2/scoreboard';
import type { OverlayCrowdsourceProps } from '@/components/v2/scoreboard';
import { pickPendingOverlayEvent } from '@/lib/chat/pickPendingOverlayEvent';
import { useScoreboardData } from '@/hooks/useScoreboardData';
import { useScoreboardChanges } from '@/hooks/useScoreboardChanges';
import { ViewerAuthModal } from '@/components/v2/auth';
import { GuestNamePrompt } from '@/components/v2/chat/GuestNamePrompt';
import { TouchButton, Badge } from '@/components/v2/primitives';
import { BottomSheet } from '@/components/v2/primitives/BottomSheet';
import { useResponsive } from '@/hooks/v2/useResponsive';
// Debug component
import { ChatDebugPanel } from '@/components/ChatDebugPanel';
// DVR components
import { BookmarkMarkers } from '@/components/v2/video/BookmarkMarkers';
import { BookmarkPanel } from '@/components/v2/video/BookmarkPanel';
import { BookmarkToast, useBookmarkToasts } from '@/components/v2/video/BookmarkToast';
import { useBookmarkMarkers } from '@/hooks/v2/useBookmarkMarkers';
import { useViewerCount } from '@/hooks/useViewerCount';
import { useVideoElementReady } from '@/hooks/useVideoElementReady';
import { PortraitStreamLayout, type PortraitTab } from '@/components/v2/layout/PortraitStreamLayout';
import { ScheduleSlotProvider, usePortraitScheduleSlot } from '@/components/v2/schedule/ScheduleSlot';
import { PlayByPlayFeed } from '@/components/v2/plays/PlayByPlayFeed';
import { WelcomeMessageBanner, isWelcomeDismissed } from '@/components/v2/WelcomeMessageBanner';
import { PlatformAnnouncementBanner } from '@/components/v2/PlatformAnnouncementBanner';
import { usePlatformAnnouncements } from '@/hooks/usePlatformAnnouncements';
import { ScoreEditGate } from '@/components/v2/scoreboard/ScoreEditGate';
import { NotifyMeForm } from '@/components/v2/NotifyMeForm';
import { ViewerIdentityBar } from '@/components/v2/ViewerIdentityBar';
import { CoachLiveStreamOffer } from '@/components/CoachLiveStreamOffer';
import { useOwnerAdminUnlock } from '@/hooks/useOwnerAdminUnlock';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4301';

// Simple chat message form component
function ChatMessageForm({ chat }: { chat: { sendMessage: (text: string) => Promise<unknown>; isConnected: boolean } }) {
  const [messageText, setMessageText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const MAX_MESSAGE_LENGTH = 240;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageText.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    try {
      await chat.sendMessage(trimmed);
      setMessageText('');
    } catch (err) {
      console.error('Failed to send message:', err);
    } finally {
      setIsSending(false);
    }
  };

  const remainingChars = MAX_MESSAGE_LENGTH - messageText.length;
  const canSend = messageText.trim().length > 0 && !isSending;

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={messageText}
          onChange={(e) => {
            const value = e.target.value;
            if (value.length <= MAX_MESSAGE_LENGTH) {
              setMessageText(value);
            }
          }}
          placeholder="Type a message..."
          disabled={isSending || !chat.isConnected}
          maxLength={MAX_MESSAGE_LENGTH}
          data-testid="input-chat-message"
          className="min-h-[44px] text-base flex-1 bg-background/80 border-outline text-white placeholder:text-white/50"
          aria-label="Chat message input"
        />
        <TouchButton
          type="submit"
          disabled={!canSend || !chat.isConnected}
          data-testid="btn-send-message"
          className="min-h-[44px] min-w-[80px] text-base font-medium"
          variant="primary"
          aria-label="Send message"
        >
          Send
        </TouchButton>
      </div>
      <div className="text-xs text-muted-foreground text-right">
        {remainingChars} character{remainingChars !== 1 ? 's' : ''} remaining
      </div>
    </form>
  );
}

export interface Bootstrap {
  slug: string;
  directStreamId?: string;
  parentSlug?: string;
  gameId: string | null;
  streamUrl: string | null;
  /** True when the server withheld streamUrl because this paywalled stream is not yet entitled. */
  streamLocked?: boolean;
  chatEnabled: boolean;
  title: string;
  paywallEnabled?: boolean;
  priceInCents?: number;
  paywallScope?: 'game' | 'team';
  paywallMessage?: string | null;
  allowSavePayment?: boolean;
  /** When false, viewer cannot pay yet (coach setup incomplete). Undefined means ready. */
  paymentsReady?: boolean;
  /** The team page's season pass, offered next to this page's ticket. */
  seasonPass?: SeasonPassOffer | null;
  scoreboardEnabled?: boolean;
  scoreboardHomeTeam?: string | null;
  scoreboardAwayTeam?: string | null;
  scoreboardHomeColor?: string | null;
  scoreboardAwayColor?: string | null;
  welcomeMessage?: string | null;
  allowViewerScoreEdit?: boolean;
  allowViewerNameEdit?: boolean;
  allowViewerReporting?: boolean;
  eventConfirmThreshold?: number;
  sport?: string;
  allowAnonymousChat?: boolean;
  allowAnonymousScoreEdit?: boolean;
  // Scheduling & reminders
  scheduledStartAt?: string | null;
  sendReminders?: boolean;
  reminderMinutes?: number;
  // Stream provider metadata (for Mux Player selection)
  streamProvider?: string | null;
  muxPlaybackId?: string | null;
  protectionLevel?: string | null;
  muxStreamType?: 'live' | 'on-demand' | 'live:dvr' | 'll-live' | 'll-live:dvr';
}

export type FontSize = 'small' | 'medium' | 'large';

export interface ChatOverlayProps {
  chat: ReturnType<typeof useGameChat>;
  isVisible: boolean;
  onToggle: () => void;
  position?: 'left' | 'right';
  fontSize?: FontSize;
}

export interface DirectStreamPageConfig {
  // Data fetching
  bootstrapUrl: string;
  updateStreamUrl: string;
  
  // Display
  title: string;
  subtitle?: string;
  sharePath: string;
  
  // Branding
  headerClassName?: string;
  containerClassName?: string;
  
  // Features
  enableFontSize?: boolean;
  fontSizeStorageKey?: string;
  
  // Callbacks
  onBootstrapLoaded?: (bootstrap: Bootstrap) => void;
  onStreamStatusChange?: (status: 'loading' | 'playing' | 'offline' | 'incoming' | 'error') => void;
}

interface DirectStreamPageBaseProps {
  config: DirectStreamPageConfig;
  children?: ReactNode;
}

/** Shown in the sheet a fan is saving from when their sign-in ran out and the page renews it. */
const SIGN_IN_RENEWED = 'Your sign-in had run out, so that was not saved. Save it again.';

export function DirectStreamPageBase({ config, children }: DirectStreamPageBaseProps) {
  const playerRef = useRef<MediaPlayerInstance>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [status, setStatus] = useState<'loading' | 'playing' | 'offline' | 'incoming' | 'error'>('loading');
  const [mediaReady, setMediaReady] = useState(false);
  const [fontSize, setFontSize] = useState<FontSize>('medium');
  const [isChatOverlayVisible, setIsChatOverlayVisible] = useState(false);
  const [isScoreboardOverlayVisible, setIsScoreboardOverlayVisible] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [adminJwt, setAdminJwt] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showViewerAuthModal, setShowViewerAuthModal] = useState(false);
  const [showInlineRegistration, setShowInlineRegistration] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  // Bookmark panel uses useCollapsiblePanel (bookmarkPanel) instead of local state
  const [guestDisplayName, setGuestDisplayName] = useState<string | null>(null);
  const [isEditingGuestName, setIsEditingGuestName] = useState(false);
  const [showGuestNamePrompt, setShowGuestNamePrompt] = useState(false);
  const [guestNameError, setGuestNameError] = useState<string | null>(null);
  // Why the sign-up sheet is open: it words itself for chat, the score, or the clock and the half.
  const [joinReason, setJoinReason] = useState<'chat' | 'score' | 'clock'>('chat');
  // The server's own sentence when a refused change opened the sheet ("Your sign-in expired. ...").
  const [joinNotice, setJoinNotice] = useState<string | null>(null);

  // Fullscreen hook (v2)
  const { isFullscreen } = useFullscreen(containerRef.current);

  // v2 Responsive hook (replaces manual detection)
  const { isMobile, isTablet, isDesktop, isTouch, breakpoint, chatPosition, scoreboardPosition, orientation } = useResponsive();
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  const [portraitActiveTab, setPortraitActiveTab] = useState<PortraitTab>('chat');
  const portraitSchedule = usePortraitScheduleSlot();
  const [welcomeBannerDismissed, setWelcomeBannerDismissed] = useState(false);
  const [showNotifyMe, setShowNotifyMe] = useState(false);
  const isPortrait = isMobile && orientation === 'portrait';
  const unlockSlug =
    (bootstrap?.parentSlug || bootstrap?.slug?.split('/')[0] || '').toLowerCase() || null;
  const { adminToken: ownerAdminToken, viewerInfo: ownerViewerInfo } = useOwnerAdminUnlock(unlockSlug);

  const handlePlayerStatus = useCallback(
    (next: 'loading' | 'playing' | 'offline' | 'incoming' | 'error') => {
      setStatus(next);
      if (next === 'playing') setMediaReady(true);
      if (next === 'error' || next === 'offline' || next === 'incoming') setMediaReady(false);
      config.onStreamStatusChange?.(next);
    },
    [config],
  );

  const isScheduledWithinMinutes = (scheduledAt: string | null | undefined, minutes: number): boolean => {
    if (!scheduledAt) return false;
    const at = new Date(scheduledAt).getTime();
    const now = Date.now();
    return at >= now && at - now <= minutes * 60 * 1000;
  };

  // Paywall hook - manages paywall state based on bootstrap
  const paywall = usePaywall({
    slug: bootstrap?.slug || '',
    enabled: false, // We use bootstrap data directly, not API fetch
    demoMode: false,
  });

  // Track if paywall check is complete
  const [paywallChecked, setPaywallChecked] = useState(false);
  
  // The server decides: a paywalled bootstrap comes back with streamLocked=false
  // only for a valid access token or the stream admin.
  const isPaywallBlocked = Boolean(bootstrap?.paywallEnabled && bootstrap?.streamLocked !== false && !paywall.hasPaid);
  const accessStreamKey = useMemo(() => streamKeyFromBootstrapUrl(config.bootstrapUrl), [config.bootstrapUrl]);

  const markMediaReadyFromVideo = useCallback(() => {
    setMediaReady(true);
    setStatus((prev) => (prev === 'loading' ? 'playing' : prev));
  }, []);
  useVideoElementReady(
    containerRef,
    Boolean(streamUrl) && !isPaywallBlocked && status !== 'error',
    markMediaReadyFromVideo,
    streamUrl,
  );

  // Collapsible panel state (non-fullscreen mode)
  // Use a stable key derived from bootstrapUrl (constant from first render)
  // This avoids the timing issue where bootstrap?.slug changes after load
  const stableKey = useMemo(() => {
    // Extract a stable identifier from the bootstrapUrl
    // e.g., /api/public/direct/tchs/events/soccer-20260109-varsity/bootstrap -> tchs-soccer-20260109-varsity
    // e.g., /api/direct/tchs/bootstrap -> tchs
    const parts = config.bootstrapUrl.split('/').filter(p => p && p !== 'api' && p !== 'public' && p !== 'direct' && p !== 'events' && p !== 'bootstrap');
    return parts.join('-') || 'default';
  }, [config.bootstrapUrl]);
  
  const scoreboardPanel = useCollapsiblePanel({
    edge: 'left',
    defaultCollapsed: true, // Collapsed by default
    storageKey: `scoreboard-collapsed-${stableKey}`,
  });

  const chatPanel = useCollapsiblePanel({
    edge: 'right',
    defaultCollapsed: true, // Collapsed by default
    storageKey: `chat-collapsed-${stableKey}`, // Per-page storage
  });

  const bookmarkPanel = useCollapsiblePanel({
    edge: 'right',
    defaultCollapsed: true,
    storageKey: `bookmark-collapsed-${stableKey}`,
  });

  // Collapse all panels when orientation or layout changes (portrait ↔ landscape, mobile ↔ desktop).
  // Panels stay collapsed (persisted) until the user opens them again.
  const layoutKeyRef = useRef<string | null>(null);
  const layoutKey = `${isPortrait}-${isMobile}-${breakpoint}`;
  useEffect(() => {
    if (layoutKeyRef.current !== null && layoutKeyRef.current !== layoutKey) {
      scoreboardPanel.collapse();
      chatPanel.collapse();
      bookmarkPanel.collapse();
      setIsMobileChatOpen(false);
      setPortraitActiveTab('chat');
    }
    layoutKeyRef.current = layoutKey;
  }, [layoutKey, scoreboardPanel.collapse, chatPanel.collapse, bookmarkPanel.collapse]);

  // Sync welcome banner dismissed state with localStorage when bootstrap changes
  useEffect(() => {
    if (!bootstrap?.slug || !bootstrap?.welcomeMessage?.trim()) {
      setWelcomeBannerDismissed(true);
      return;
    }
    setWelcomeBannerDismissed(isWelcomeDismissed(bootstrap.slug, bootstrap.welcomeMessage));
  }, [bootstrap?.slug, bootstrap?.welcomeMessage]);

  // Load font size preference
  useEffect(() => {
    if (!config.enableFontSize || !config.fontSizeStorageKey) return;

    const saved = localStorage.getItem(config.fontSizeStorageKey);
    if (saved === 'small' || saved === 'medium' || saved === 'large') {
      setFontSize(saved);
    }
  }, [config.enableFontSize, config.fontSizeStorageKey]);

  // Save font size preference
  const handleFontSizeChange = (size: FontSize) => {
    if (!config.fontSizeStorageKey) return;
    setFontSize(size);
    localStorage.setItem(config.fontSizeStorageKey, size);
  };

  // Load bootstrap data
  useEffect(() => {
    // Send proof of payment (the access token from the watch link) so the
    // server returns the gated streamUrl to a buyer. Anonymous callers get a
    // null streamUrl — the paywall is enforced server-side, not just in the UI.
    const accessToken = captureAccessToken(accessStreamKey);
    const bootstrapFetchUrl = config.bootstrapUrl;
    console.log('[DirectStream] 🚀 Fetching bootstrap from:', bootstrapFetchUrl);
    setStatus('loading');
    setMediaReady(false);

    apiRequest<Bootstrap>(bootstrapFetchUrl, { retries: 1, headers: accessHeaders(accessToken) })
      .then((data: Bootstrap) => {
        console.log('[DirectStream] 📡 Bootstrap response received');
        
        if (!data) {
          console.log('[DirectStream] No bootstrap data returned');
          return;
        }
        
        console.log('[DirectStream] ✅ Bootstrap loaded:', {
          slug: data.slug,
          streamUrl: data.streamUrl,
          title: data.title,
          paywallEnabled: data.paywallEnabled,
          chatEnabled: data.chatEnabled,
          scoreboardEnabled: data.scoreboardEnabled
        });
        
        setBootstrap(data);
        config.onBootstrapLoaded?.(data);
        
        // Check paywall status before initializing player
        if (data.paywallEnabled) {
          setPaywallChecked(true);
          if (data.streamLocked === false) {
            // Server accepted the access token (or the stream admin): play.
            console.log('[DirectStream] ✅ Paid access confirmed by server');
            if (data.streamUrl) {
              setStreamUrl(data.streamUrl);
            } else {
              setStatus(isScheduledWithinMinutes(data.scheduledStartAt, 30) ? 'incoming' : 'offline');
            }
          } else {
            // No valid proof of payment. A saved token that no longer works is dropped.
            if (accessToken) clearAccessToken(accessStreamKey);
            console.log('[DirectStream] 🔒 Paywall enabled, showing paywall modal');
            paywall.openPaywall();
            setStatus('loading'); // Keep loading until payment
          }
        } else {
          // No paywall - proceed normally
          setPaywallChecked(true);
          if (data.streamUrl) {
            console.log('[DirectStream] ▶️ Initializing player with streamUrl');
            setStreamUrl(data.streamUrl);
          } else {
            console.warn('[DirectStream] ⚠️ No streamUrl in bootstrap data');
            setStatus(isScheduledWithinMinutes(data.scheduledStartAt, 30) ? 'incoming' : 'offline');
          }
        }
      })
      .catch((err) => {
        console.error('[DirectStream] ❌ Bootstrap fetch error:', err);
        if (err.status === 404) {
          console.warn('[DirectStream] 404: Stream not found');
        }
        setStatus('offline');
      });
  }, [config.bootstrapUrl]);

  // Auto-refresh bootstrap every 30s when status is incoming (stream not yet live)
  useEffect(() => {
    if (status !== 'incoming' || !config.bootstrapUrl) return;
    const intervalId = setInterval(() => {
      // Carry the access token so a buyer waiting on a scheduled paywalled
      // stream receives the gated streamUrl once it goes live.
      apiRequest<Bootstrap>(config.bootstrapUrl, {
        retries: 1,
        headers: accessHeaders(getAccessToken(accessStreamKey)),
      })
        .then((data: Bootstrap) => {
          if (data?.streamUrl) {
            setBootstrap(data);
            setStreamUrl(data.streamUrl);
            setStatus('loading');
          }
        })
        .catch((err) => {
          console.error('Bootstrap refresh failed:', err);
        });
    }, 30_000);
    return () => clearInterval(intervalId);
  }, [status, config.bootstrapUrl]);

  // Chat integration
  // Use real gameId if available, otherwise generate hash-based temporary gameId
  const effectiveGameId = bootstrap?.gameId || (bootstrap?.slug ? hashSlugSync(bootstrap.slug) : null);
  const viewer = useViewerIdentity({ 
    gameId: effectiveGameId,
    slug: bootstrap?.slug // Use bootstrap.slug, not config.slug
  });

  useEffect(() => {
    if (!ownerAdminToken) return;
    setAdminJwt(ownerAdminToken);
    setIsAdmin(true);
    if (ownerViewerInfo) {
      viewer.setExternalIdentity(ownerViewerInfo);
    }
    // viewer identity is stable for this page load; do not re-run on its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerAdminToken, ownerViewerInfo]);

  // Global viewer authentication for cross-stream support
  const globalAuth = useGlobalViewerAuth();

  // After a successful purchase the streamUrl is still gated server-side, so the
  // client must fetch the now-entitled URL (verify-access) rather than reading it
  // from the paywalled bootstrap (which returned null). Retries cover the brief
  // window while the entitlement is being created. Declared after globalAuth/viewer
  // so its dependency array does not reference them before initialization.
  const closePaywall = paywall.closePaywall;
  const unlockStreamAfterPurchase = useCallback((streamSlug: string) => {
    // Proof of access is the saved access token or the stream admin's JWT.
    apiRequest<{ hasAccess: boolean; streamUrl?: string | null; muxPlaybackId?: string | null }>(
      `/api/direct/${streamSlug}/verify-access`,
      { retries: 2, headers: accessHeaders(getAccessToken(accessStreamKey), adminJwt) }
    )
      .then(result => {
        if (!result.hasAccess) return;
        setBootstrap(prev =>
          prev
            ? { ...prev, streamLocked: false, muxPlaybackId: result.muxPlaybackId ?? prev.muxPlaybackId }
            : prev
        );
        closePaywall();
        if (result.streamUrl) setStreamUrl(result.streamUrl);
      })
      .catch(err => console.error('[DirectStream] Stream unlock failed:', err));
  }, [accessStreamKey, adminJwt, closePaywall]);

  // A stream admin who unlocked the admin panel watches without paying.
  useEffect(() => {
    if (adminJwt && bootstrap?.slug && bootstrap.paywallEnabled && bootstrap.streamLocked) {
      unlockStreamAfterPurchase(bootstrap.slug);
    }
  }, [adminJwt, bootstrap?.slug, bootstrap?.paywallEnabled, bootstrap?.streamLocked, unlockStreamAfterPurchase]);

  // Auto-register if globally authenticated and no paywall
  const savedSignInIsGuest = isGuestEmail(globalAuth.viewerEmail);
  /** Whether the effect below signs this fan in by itself whenever they are signed out. */
  const pageSignsFanIn =
    !!bootstrap && globalAuth.isAuthenticated && !bootstrap.paywallEnabled && !globalAuth.isLoading && !savedSignInIsGuest;
  useEffect(() => {
    // Skip if:
    // - Not bootstrapped yet
    // - No global auth
    // - Already unlocked locally
    // - Paywall is enabled
    // - Still loading global auth
    // - The saved sign-in is a name-only guest's: a guest stays a guest. Where the coach
    //   allows it they join by name again (below); elsewhere they are asked for an email.
    if (
      !bootstrap ||
      !globalAuth.isAuthenticated ||
      viewer.isUnlocked ||
      bootstrap.paywallEnabled ||
      globalAuth.isLoading ||
      savedSignInIsGuest
    ) {
      return;
    }

    const autoRegister = async () => {
      try {
        const data = await apiRequest<{
          isNewRegistration: boolean;
          registration?: {
            viewerIdentity: {
              email: string;
              firstName?: string;
              lastName?: string;
            };
          };
        }>(`/api/public/direct/viewer/auto-register`, {
          method: 'POST',
          body: JSON.stringify({
            directStreamSlug: bootstrap.slug,
            viewerIdentityId: globalAuth.viewerIdentityId,
          }),
        });
        
        // Auto-registration completed, now unlock the viewer locally
        // This will call the unlock API which generates a viewer token
        if (data.registration?.viewerIdentity) {
          const viewerIdentity = data.registration.viewerIdentity;
          
          // Unlock and set global auth
          try {
            const result = await viewer.unlock({
              email: viewerIdentity.email,
              firstName: viewerIdentity.firstName || '',
              lastName: viewerIdentity.lastName || '',
            });
            
            // Update global auth with the viewerId for future cross-stream access
            if (result?.viewerId) {
              globalAuth.setViewerAuth({
                viewerIdentityId: result.viewerId,
                email: viewerIdentity.email,
                firstName: viewerIdentity.firstName || undefined,
                lastName: viewerIdentity.lastName || undefined,
              });
            }
          } catch {
            // If unlock fails, log it but don't fail the auto-registration
            console.log('[DirectStreamPageBase] Auto-registration completed, but local unlock failed');
          }
        }

        console.log('[DirectStreamPageBase] Auto-registered viewer for stream:', {
          slug: bootstrap.slug,
          isNewRegistration: data.isNewRegistration,
        });
      } catch (error) {
        console.error('[DirectStreamPageBase] Auto-registration error:', error);
      }
    };

    void autoRegister();
  }, [bootstrap, globalAuth.isAuthenticated, globalAuth.viewerIdentityId, globalAuth.isLoading, savedSignInIsGuest, viewer.isUnlocked, API_URL]);

  // One sign-up after paying: the ticket signs the buyer in under the name from checkout,
  // so a paid parent can chat and keep score without filling in a second form.
  const ticketSignInTried = useRef<string | null>(null);
  useEffect(() => {
    if (!bootstrap?.paywallEnabled || bootstrap.streamLocked !== false || viewer.isUnlocked || adminJwt) return;
    const ticket = getAccessToken(accessStreamKey);
    if (!ticket || ticketSignInTried.current === ticket) return;
    ticketSignInTried.current = ticket;

    void apiRequest<{
      viewerToken: string;
      viewer: { id: string; email: string; displayName: string; firstName?: string; lastName?: string };
      gameId: string;
    }>(`/api/public/direct/${encodeURIComponent(bootstrap.slug)}/viewer/from-entitlement`, {
      method: 'POST',
      headers: accessHeaders(ticket),
    })
      .then((data) => {
        viewer.setExternalIdentity({
          viewerToken: data.viewerToken,
          viewerId: data.viewer.id,
          displayName: data.viewer.displayName,
          gameId: data.gameId,
          email: data.viewer.email,
        });
        globalAuth.setViewerAuth({
          viewerIdentityId: data.viewer.id,
          email: data.viewer.email,
          firstName: data.viewer.firstName || undefined,
          lastName: data.viewer.lastName || undefined,
        });
      })
      .catch(() => {
        // No name at checkout (409) or an old ticket: the usual sign-up form still works.
      });
  }, [bootstrap?.paywallEnabled, bootstrap?.streamLocked, bootstrap?.slug, viewer.isUnlocked, adminJwt, accessStreamKey]);

  // ---- Joining with just a name (the coach's "Chat with just a name" switch) ----
  const pageSlug = bootstrap?.slug ?? null;
  const setExternalIdentity = viewer.setExternalIdentity;
  const guestJoinInFlight = useRef(false);
  const guestJoinRefused = useRef<string | null>(null);

  /**
   * Signs the guest in under `name` (no name: a guest number) on this page.
   * Rejects with a message worth showing next to the name field.
   */
  const joinAsGuest = useCallback(async (name?: string): Promise<void> => {
    if (!pageSlug) return;
    const storageKey = 'fieldview_anon_session';
    let sessionId = localStorage.getItem(storageKey);
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      localStorage.setItem(storageKey, sessionId);
    }

    let data: { viewerToken: string; viewer: { id: string; displayName: string }; gameId: string };
    try {
      data = await apiRequest<typeof data>(
        `/api/public/direct/${encodeURIComponent(pageSlug)}/viewer/anonymous-token`,
        { method: 'POST', body: JSON.stringify({ sessionId, displayName: name?.trim() || undefined }) },
      );
    } catch (err) {
      throw new Error(getParticipationMessage(err));
    }

    setExternalIdentity({
      viewerToken: data.viewerToken,
      viewerId: data.viewer.id,
      displayName: data.viewer.displayName,
      gameId: data.gameId,
      email: guestEmail(sessionId),
    });
    setGuestDisplayName(data.viewer.displayName);
    setGuestNameError(null);
    setShowGuestNamePrompt(false);
  }, [pageSlug, setExternalIdentity]);

  // A guest with a saved name joins by themselves; one without is asked for a name.
  // This also runs when a sign-in runs out, so the guest is signed in again or asked again.
  const allowNameOnly = !!bootstrap?.allowAnonymousChat;
  const paidPage = !!bootstrap?.paywallEnabled;
  useEffect(() => {
    if (!pageSlug || viewer.isUnlocked || !allowNameOnly) return;
    // A paid parent signs in from their ticket instead (above).
    if (paidPage && getAccessToken(accessStreamKey)) return;

    const savedName = savedGuestName(pageSlug);
    if (!savedName) {
      setShowGuestNamePrompt(true);
      return;
    }
    const attempt = `${pageSlug}:${savedName}`;
    if (guestJoinInFlight.current || guestJoinRefused.current === attempt) return;
    guestJoinInFlight.current = true;
    joinAsGuest(savedName)
      .catch((err: unknown) => {
        // The saved name no longer works (or there is no connection): ask, and say why.
        guestJoinRefused.current = attempt;
        setGuestNameError(err instanceof Error ? err.message : null);
        setShowGuestNamePrompt(true);
      })
      .finally(() => {
        guestJoinInFlight.current = false;
      });
  }, [pageSlug, allowNameOnly, paidPage, viewer.isUnlocked, accessStreamKey, joinAsGuest]);

  // Once signed in (any way), the name prompt has nothing left to ask.
  useEffect(() => {
    if (viewer.isUnlocked) setShowGuestNamePrompt(false);
  }, [viewer.isUnlocked]);

  // Check if current viewer is anonymous (for guest name change UI)
  const isAnonymousViewer = useMemo(() => {
    try {
      const saved = localStorage.getItem('fieldview_viewer_identity');
      if (saved) {
        const identity = JSON.parse(saved);
        return isGuestEmail(identity.email);
      }
    } catch { /* ignore */ }
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read when the sign-in changes
  }, [viewer.isUnlocked, viewer.token]);

  // Handler to change anonymous guest name
  const handleChangeGuestName = useCallback(async (newName: string) => {
    const trimmed = newName.trim();
    if (!pageSlug || !trimmed) return;
    try {
      await joinAsGuest(trimmed);
      saveGuestName(pageSlug, trimmed);
      setIsEditingGuestName(false);
    } catch (err) {
      // Keep the field open with the reason (a name kept for the coach, no connection).
      setGuestNameError(err instanceof Error ? err.message : 'Could not change the name. Try again.');
    }
  }, [pageSlug, joinAsGuest]);

  // Handler for guest name submission from prompt (the prompt shows a rejection itself)
  const handleGuestNameSubmit = useCallback(async (name: string) => {
    try {
      await joinAsGuest(name);
    } catch (err) {
      forgetGuestName(pageSlug);
      throw err;
    }
  }, [joinAsGuest, pageSlug]);

  // The sign-up sheet's submit: just a name when the coach allows it, else name and email.
  const handleJoinSubmit = async (email: string, name: string) => {
    setJoinNotice(null);
    if (!allowNameOnly) {
      await handleViewerRegister(email, name);
      return;
    }
    try {
      await joinAsGuest(name);
      saveGuestName(pageSlug, name);
      setShowViewerAuthModal(false);
    } catch (err) {
      setGuestNameError(err instanceof Error ? err.message : 'Could not join. Try again.');
      throw err;
    }
  };

  // Handler for viewer registration via v2 modal
  const handleViewerRegister = async (email: string, name: string) => {
    // Parse name into firstName and lastName
    const nameParts = name.trim().split(' ');
    const firstName = nameParts[0] || '';
    const lastName = nameParts.slice(1).join(' ') || '';

    try {
      // Unlock the viewer locally (calls the unlock API) - returns viewerId immediately
      const result = await viewer.unlock({ email, firstName, lastName });
      
      // After successful unlock, save to global auth for cross-stream access
      // Use the returned viewerId instead of viewer.viewerId (which is async state)
      if (result?.viewerId) {
        globalAuth.setViewerAuth({
          viewerIdentityId: result.viewerId,
          email,
          firstName: firstName || undefined,
          lastName: lastName || undefined,
          // registeredAt is auto-added by setViewerAuth
        });
        // Auto-subscribe to stream reminders when stream is scheduled
        if (bootstrap?.scheduledStartAt && bootstrap?.sendReminders !== false) {
          void apiRequest<void>(`/api/public/direct/${bootstrap.slug}/notify-me`, {
            method: 'POST',
            body: JSON.stringify({ viewerIdentityId: result.viewerId }),
          }).catch(() => { /* best-effort */ });
        }
      }

      setShowViewerAuthModal(false);
    } catch (error) {
      console.error('Viewer registration failed:', error);
      // Don't close modal on error
      throw error; // Re-throw so the form can handle it
    }
  };

  // One live connection per viewer, to this page's own chat (the team page, or one game).
  // The token names the Game row the server checks it against; on a page that had no chat
  // yet, the page's own guess is not that id until it is loaded again.
  const chat = useGameChat({
    gameId: viewerTokenGameId(viewer.token) ?? effectiveGameId,
    viewerToken: viewer.token,
    slug: bootstrap?.slug,
    enabled: bootstrap?.chatEnabled === true,
  });

  // The same connection, in the shape the v2 Chat component takes
  const chatV2 = useChatV2Adapter(chat, viewer.token || undefined);

  // Sending: when the server no longer knows the sign-in (401), forget it so the page
  // signs the viewer in again or shows the name field. The chat leaves the screen while
  // that happens, so the text is kept here and handed to the message field when the chat
  // is back. For any other failure ChatInput itself keeps the text and shows the reason.
  const dropViewerToken = viewer.dropToken;
  const sendChatMessage = chat.sendMessage;
  const [unsentChat, setUnsentChat] = useState<string | null>(null);
  const clearUnsentChat = useCallback(() => setUnsentChat(null), []);
  const sendChat = useCallback(async (text: string): Promise<void> => {
    try {
      await sendChatMessage(text);
    } catch (err) {
      if (errorStatus(err) === 401) {
        setUnsentChat(text);
        dropViewerToken();
      }
      throw err;
    }
  }, [sendChatMessage, dropViewerToken]);

  // News from FieldView (posted by the super admin): a banner above the video, and a
  // row in every chat, placed by the time it was posted.
  const platformNews = usePlatformAnnouncements();
  const chatMessages = useMemo(() => {
    if (platformNews.announcements.length === 0) return chatV2.messages;
    const news = platformNews.announcements.map((a) => ({
      id: `fieldview-announcement-${a.id}`,
      userId: 'fieldview',
      userName: 'FieldView',
      userColor: '#38bdf8',
      message: a.message,
      timestamp: new Date(a.createdAt),
      isAdminBroadcast: true,
      broadcastLabel: 'FieldView',
    }));
    // The chat list is newest first; the news takes its place by the time it was posted.
    return [...chatV2.messages, ...news].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }, [chatV2.messages, platformNews.announcements]);

  // v2 Scoreboard hook (data fetching for v2 Scoreboard component)
  const scoreboardData = useScoreboardData({
    slug: bootstrap?.slug || null,
    enabled: bootstrap?.scoreboardEnabled === true,
    viewerToken: viewer.token,
    adminToken: adminJwt,
    allowAnonymousEdit: bootstrap?.allowAnonymousScoreEdit && bootstrap?.allowViewerScoreEdit,
  });

  const reporting = useMemo(() => {
    if (!bootstrap?.allowViewerReporting || !viewer.token || !bootstrap.slug) return undefined;
    return {
      sportId: bootstrap.sport || 'generic',
      homeTeamName: scoreboardData.homeTeam.name || 'Home',
      awayTeamName: scoreboardData.awayTeam.name || 'Away',
      viewerId: viewer.viewerId || undefined,
      isProducer: !!adminJwt,
      onReport: (eventTypeId: string, team?: 'home' | 'away', detail?: import('@/components/v2/chat/Chat').ReportDetail) => {
        void reportGameEvent(bootstrap.slug, viewer.token!, {
          eventTypeId,
          team,
          jerseyNumber: detail?.jerseyNumber,
          detail: detail?.detail,
          detailValue: detail?.detailValue,
          note: detail?.note,
          // filmTimeSeconds from detail takes precedence (explicitly set by caller);
          // fall back to the live currentTime captured at report time
          filmTimeSeconds: detail?.filmTimeSeconds ?? Math.floor(currentTime),
        });
      },
      onConfirmEvent: (eventId: string) => {
        void confirmGameEvent(bootstrap.slug, eventId, viewer.token!);
      },
      onResolveEvent: adminJwt
        ? (eventId: string, action: 'confirm' | 'reject') => {
            void resolveGameEvent(bootstrap.slug, eventId, action, adminJwt);
          }
        : undefined,
    };
  }, [
    bootstrap?.allowViewerReporting,
    bootstrap?.slug,
    bootstrap?.sport,
    viewer.token,
    viewer.viewerId,
    scoreboardData.homeTeam.name,
    scoreboardData.awayTeam.name,
    adminJwt,
    currentTime,
  ]);

  const [overlayReport, setOverlayReport] = useState<{
    category: 'scoring' | 'period';
    team?: 'home' | 'away';
  } | null>(null);
  const [clockSheetOpen, setClockSheetOpen] = useState(false);
  const [halfSheetOpen, setHalfSheetOpen] = useState(false);

  const overlayCrowdsource = useMemo((): OverlayCrowdsourceProps | undefined => {
    if (!reporting) return undefined;
    const pending = pickPendingOverlayEvent(chatV2.messages);
    return {
      enabled: true,
      pendingEvent: pending ? toOverlayPendingEvent(pending) : null,
      viewerId: viewer.viewerId || undefined,
      onTapTeam: (team) => setOverlayReport({ category: 'scoring', team }),
      onTapPeriod: () => setOverlayReport({ category: 'period' }),
      onConfirmPending: reporting.onConfirmEvent,
    };
  }, [reporting, chatV2.messages, viewer.viewerId]);

  // The coach lets fans keep score, but this viewer has not said who they are: the board
  // still takes the tap, and the tap asks for a name instead of leaving them with no way
  // in. The score is asked for only where the coach has not opened it to unnamed guests;
  // the clock and the half always are, because the server takes those only from someone
  // signed in (see scorekeepingAccess).
  const {
    editable: scoreboardEditable,
    scoreNeedsName,
    clockNeedsName,
  } = scorekeepingAccess({
    isCoach: !!adminJwt,
    signedIn: !!viewer.isUnlocked,
    allowViewerScoreEdit: bootstrap?.allowViewerScoreEdit,
    allowAnonymousScoreEdit: bootstrap?.allowAnonymousScoreEdit,
    allowViewerReporting: bootstrap?.allowViewerReporting,
  });

  /**
   * Opens the sign-up sheet: just a name when the coach allows that, else name and email.
   * `notice` is the server's sentence when a refused change sent the viewer here.
   */
  const askForName = useCallback((reason: 'chat' | 'score' | 'clock', notice?: string) => {
    setJoinReason(reason);
    setJoinNotice(notice ?? null);
    setGuestNameError(null);
    setShowViewerAuthModal(true);
  }, []);

  // The page signs a fan it knows back in by itself. Once it has, a name sheet that opened
  // because the server refused a change has nothing left to ask.
  const viewerSignedIn = viewer.isUnlocked;
  useEffect(() => {
    if (!joinNotice || !viewerSignedIn) return;
    setShowViewerAuthModal(false);
    setJoinNotice(null);
  }, [joinNotice, viewerSignedIn]);

  const scoreHistory = useScoreboardChanges(bootstrap?.slug ?? null);
  const refreshScoreHistory = scoreHistory.refresh;

  /**
   * Makes a scoreboard change. When the server refuses it for want of a sign-in (there is
   * none, or it has run out), the old sign-in is forgotten and the viewer is asked for a
   * name, instead of being left with a message and no field. It resolves in that case, so
   * the control that was saving closes and the name sheet takes its place; any other
   * failure goes back to that control to show.
   */
  const changeScoreboard = async (reason: 'score' | 'clock', change: () => Promise<void>): Promise<void> => {
    try {
      await change();
    } catch (err) {
      // The coach's sign-in is the admin panel's, not a name: leave their failures alone.
      if (adminJwt || errorStatus(err) !== 401) throw err;
      const hadSignIn = Boolean(viewer.token);
      dropViewerToken();
      // A fan the page knows by email is signed back in by the page itself. Keep them in the
      // sheet they are in and let them save again, instead of asking for what we have.
      if (hadSignIn && pageSignsFanIn) throw new Error(SIGN_IN_RENEWED);
      askForName(reason, err instanceof Error ? err.message : undefined);
    }
  };

  const commitScore = async (team: 'home' | 'away', score: number) => {
    if (scoreNeedsName) {
      askForName('score');
      return;
    }
    await changeScoreboard('score', async () => {
      await scoreboardData.updateScore(team, score);
      await refreshScoreHistory();
    });
  };
  const saveClock = (seconds: number) =>
    changeScoreboard('clock', async () => {
      await scoreboardData.setClock(seconds);
      await refreshScoreHistory();
    });
  const toggleClock = () =>
    changeScoreboard('clock', () => scoreboardData.runClock(scoreboardData.clockRunning ? 'pause' : 'start'));
  const savePeriod = (period: number) =>
    changeScoreboard('clock', async () => {
      await scoreboardData.setPeriod(period);
      await refreshScoreHistory();
    });
  /** Asked by every score control when tapped: a viewer with no name is asked for one first. */
  const beforeScoreEdit = useMemo(
    () =>
      scoreNeedsName
        ? () => {
            askForName('score');
            return false;
          }
        : null,
    [scoreNeedsName, askForName],
  );
  const openClockSheet = () => (clockNeedsName ? askForName('clock') : setClockSheetOpen(true));
  const openHalfSheet = () => (clockNeedsName ? askForName('clock') : setHalfSheetOpen(true));

  // The sign-up sheet's wording, for both places it is drawn.
  const keepingScore = joinReason !== 'chat';
  const joinSheet = {
    title: keepingScore ? 'Add your name' : 'Join the Chat',
    description: keepingScore
      ? allowNameOnly
        ? 'The coach lets fans keep score. Your name shows next to the changes you make.'
        : joinReason === 'clock'
          ? 'The coach lets fans keep score. Register your name and email to change the clock or the half.'
          : 'The coach lets fans keep score. Register your name and email to change the score.'
      : allowNameOnly
        ? 'Type the name to show next to your messages.'
        : 'Register your email to start chatting',
    submitLabel: keepingScore ? 'Save my name' : undefined,
    error: joinNotice ?? (allowNameOnly ? guestNameError : viewer.error),
  };

  // Live viewer count
  const viewerCount = useViewerCount({
    slug: bootstrap?.slug || null,
    enabled: !!bootstrap,
  });

  // Bookmark toast notifications (real-time SSE announcements)
  const bookmarkToasts = useBookmarkToasts();

  // Bookmark markers for the timeline (with SSE real-time + toast callback)
  const bookmarkMarkers = useBookmarkMarkers({
    directStreamId: bootstrap?.directStreamId,
    viewerId: viewer.viewerId || undefined,
    enabled: !!streamUrl && !isPaywallBlocked,
    onBookmarkReceived: useCallback((bookmark: { id: string; viewerIdentityId?: string | null; timestampSeconds: number; label: string }) => {
      // Don't show toast for own bookmarks (they already see the optimistic marker)
      if (bookmark.viewerIdentityId === viewer.viewerId) return;
      const secs = bookmark.timestampSeconds;
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      const s = Math.floor(secs % 60);
      const time = h > 0
        ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
        : `${m}:${s.toString().padStart(2, '0')}`;
      bookmarkToasts.addToast({
        id: bookmark.id,
        label: bookmark.label,
        timestampSeconds: bookmark.timestampSeconds,
        time,
      });
    }, [viewer.viewerId, bookmarkToasts.addToast]),
  });

  // Notify status changes
  useEffect(() => {
    config.onStreamStatusChange?.(status);
  }, [status, config]);

  // Keyboard shortcuts: C for chat, S for scoreboard, Escape to close panels
  // Note: F (fullscreen), Space (play/pause), M (mute), arrows (seek) are handled by Vidstack
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only if not typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      // C toggles chat in fullscreen mode (overlay)
      if ((e.key === 'c' || e.key === 'C') && isFullscreen && viewer.isUnlocked) {
        e.preventDefault();
        setIsChatOverlayVisible(!isChatOverlayVisible);
      }

      // C toggles chat in normal mode (corner peek)
      if ((e.key === 'c' || e.key === 'C') && !isFullscreen && bootstrap?.chatEnabled) {
        e.preventDefault();
        setIsChatOpen(!isChatOpen);
      }

      // S toggles scoreboard in fullscreen mode
      if ((e.key === 's' || e.key === 'S') && isFullscreen && bootstrap?.scoreboardEnabled) {
        e.preventDefault();
        setIsScoreboardOverlayVisible(!isScoreboardOverlayVisible);
      }

      // S toggles scoreboard collapse in non-fullscreen mode
      if ((e.key === 's' || e.key === 'S') && !isFullscreen && bootstrap?.scoreboardEnabled) {
        e.preventDefault();
        scoreboardPanel.toggle();
      }

      // C toggles chat collapse in non-fullscreen mode (if not already handled)
      if ((e.key === 'c' || e.key === 'C') && !isFullscreen && bootstrap?.chatEnabled && !isChatOpen) {
        e.preventDefault();
        chatPanel.toggle();
      }

      // B toggles bookmark panel (portrait: switches tab; landscape/desktop: toggles collapsible panel)
      if ((e.key === 'b' || e.key === 'B') && viewer.isUnlocked) {
        e.preventDefault();
        if (isPortrait) {
          setPortraitActiveTab(prev => prev === 'bookmarks' ? 'chat' : 'bookmarks');
        } else {
          bookmarkPanel.toggle();
        }
      }

      // Escape closes panels in priority order
      if (e.key === 'Escape') {
        if (!bookmarkPanel.isCollapsed) {
          e.preventDefault();
          bookmarkPanel.collapse();
        } else if (isMobileChatOpen) {
          e.preventDefault();
          setIsMobileChatOpen(false);
        } else if (isChatOpen) {
          e.preventDefault();
          setIsChatOpen(false);
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, isChatOverlayVisible, isScoreboardOverlayVisible, isChatOpen, isMobileChatOpen, bookmarkPanel.isCollapsed, bookmarkPanel.toggle, bookmarkPanel.collapse, viewer.isUnlocked, bootstrap?.chatEnabled, bootstrap?.scoreboardEnabled, scoreboardPanel.toggle, chatPanel.toggle, isPortrait, setPortraitActiveTab]);

  // ==========================================
  // Portrait Mode Layout (mobile only)
  // ==========================================
  if (isPortrait) {
    const showWelcomeBanner = !!bootstrap?.welcomeMessage?.trim() && !welcomeBannerDismissed;
    return (
      <ScoreEditGate.Provider value={beforeScoreEdit}>
        {platformNews.banner && (
          <PlatformAnnouncementBanner
            id={platformNews.banner.id}
            message={platformNews.banner.message}
            onDismiss={platformNews.dismiss}
          />
        )}
        {showWelcomeBanner && bootstrap?.slug && (
          <WelcomeMessageBanner
            message={bootstrap.welcomeMessage!}
            slug={bootstrap.slug}
            onDismiss={() => setWelcomeBannerDismissed(true)}
          />
        )}
        <PortraitStreamLayout
          // Video section: player + all overlays + bookmark controls
          videoSection={
            <div
              ref={containerRef}
              className="relative w-full h-full bg-gradient-to-br from-gray-900 to-black border border-white/15 rounded-lg overflow-hidden"
            >
              {/* Viewer identity (portrait) - top right */}
              {globalAuth.isAuthenticated && (
                <div className="absolute top-2 right-2 z-10">
                  <ViewerIdentityBar />
                </div>
              )}
              {/* Paywall Blocker Overlay */}
              {isPaywallBlocked && paywallChecked && bootstrap && (
                <div className="absolute inset-0 flex items-center justify-center z-30 bg-gradient-to-br from-gray-900/95 to-black/95 backdrop-blur-sm">
                  <div className="text-center text-white max-w-xs mx-auto px-4">
                    <div className="w-16 h-16 mx-auto mb-4 bg-amber-600/20 rounded-full flex items-center justify-center border border-amber-500/30">
                      <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                    </div>
                    <h2 className="text-xl font-bold mb-2">Premium Stream</h2>
                    <p className="text-gray-400 text-xs mb-2">{bootstrap?.paywallMessage || 'Payment required'}</p>
                    <p className="text-lg font-bold text-amber-400 mb-3">${((bootstrap?.priceInCents || 0) / 100).toFixed(2)}</p>
                    <TouchButton onClick={paywall.openPaywall} variant="primary" size="sm" className="bg-amber-500 hover:bg-amber-600">
                      Unlock Stream
                    </TouchButton>
                  </div>
                </div>
              )}

              {/* Status overlays */}
              {status === 'incoming' && !isEditing && (
                <div className="absolute inset-0 flex items-center justify-center z-20" data-testid="incoming-overlay">
                  <div className="text-center text-white px-4">
                    <div className="w-14 h-14 mx-auto mb-3 bg-blue-600/30 rounded-full flex items-center justify-center animate-pulse">
                      <svg className="w-7 h-7 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <h2 className="text-lg font-bold mb-1">Stream Starting Soon</h2>
                    <p className="text-gray-400 text-xs mb-2">We&apos;re connecting to the live feed. This page will auto-update.</p>
                    {bootstrap?.scheduledStartAt && (
                      <p className="text-blue-400 text-xs">Scheduled: {new Date(bootstrap.scheduledStartAt).toLocaleString()}</p>
                    )}
                  </div>
                </div>
              )}
              {status === 'offline' && !isEditing && (
                <div className="absolute inset-0 flex items-center justify-center z-20">
                  <div className="text-center text-white px-4">
                    <div className="w-14 h-14 mx-auto mb-3 bg-gray-700/50 rounded-full flex items-center justify-center animate-pulse">
                      <svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <h2 className="text-lg font-bold mb-1">No game right now</h2>
                    <p className="text-gray-400 text-xs">No stream configured</p>
                    {ownerAdminToken && bootstrap?.slug && (
                      <CoachLiveStreamOffer
                        slug={bootstrap.slug}
                        adminToken={ownerAdminToken}
                        onAttached={() => window.location.reload()}
                      />
                    )}
                    {bootstrap?.scheduledStartAt && (
                      <div className="mt-3">
                        <p className="text-blue-400 text-xs mb-2">
                          Scheduled: {new Date(bootstrap.scheduledStartAt).toLocaleString()}
                        </p>
                        {!showNotifyMe ? (
                          <button
                            onClick={() => setShowNotifyMe(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600/80 hover:bg-blue-500 rounded-full text-xs font-medium transition-colors"
                            data-testid="btn-notify-me"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                            </svg>
                            Notify Me
                          </button>
                        ) : (
                          <div className="mt-2 max-w-[260px] mx-auto">
                            <NotifyMeForm
                              slug={bootstrap.slug}
                              apiBase={API_URL}
                              viewerEmail={globalAuth.viewerEmail}
                              viewerIdentityId={globalAuth.viewerIdentityId}
                              viewerName={globalAuth.viewerName}
                              onViewerCreated={(viewerId, email) => {
                                globalAuth.setViewerAuth({
                                  viewerIdentityId: viewerId,
                                  email,
                                });
                              }}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {status === 'loading' && bootstrap?.streamUrl && !mediaReady && (
                <div className="absolute inset-0 flex items-center justify-center z-10 bg-black/80 backdrop-blur-sm pointer-events-none">
                  <div className="text-center text-white">
                    <div className="w-12 h-12 mx-auto mb-3 border-3 border-gray-700 border-t-blue-500 rounded-full animate-spin" />
                    <p className="text-sm font-medium">Loading stream...</p>
                  </div>
                </div>
              )}

              {/* StreamPlayer — unmount on error so Mux's native error UI is not a second overlay */}
              {streamUrl && !isPaywallBlocked && status !== 'error' && (
                <StreamPlayer
                  src={streamUrl}
                  streamProvider={bootstrap?.streamProvider}
                  muxPlaybackId={bootstrap?.muxPlaybackId}
                  streamType={bootstrap?.muxStreamType}
                  playerRef={playerRef}
                  onStatusChange={handlePlayerStatus}
                  onTimeUpdate={setCurrentTime}
                  onDurationChange={setDuration}
                  className="absolute inset-0 w-full h-full"
                  metadata={{
                    video_title: bootstrap?.title ?? config.title,
                    player_name: 'FieldView.Live',
                  }}
                >
                  {bootstrap?.scoreboardEnabled && (
                    <MiniScoreOverlay
                      homeTeam={scoreboardData.homeTeam}
                      awayTeam={scoreboardData.awayTeam}
                      period={scoreboardData.period}
                      time={scoreboardData.time}
                      sportId={scoreboardData.sportId ?? bootstrap?.sport}
                      crowdsource={overlayCrowdsource}
                      onEditClock={scoreboardEditable ? openClockSheet : undefined}
                      onEditPeriod={scoreboardEditable ? openHalfSheet : undefined}
                      onCommitScore={scoreboardEditable ? commitScore : undefined}
                    />
                  )}
                  {bookmarkMarkers.bookmarks.length > 0 && duration > 0 && (
                    <BookmarkMarkers
                      bookmarks={bookmarkMarkers.bookmarks}
                      duration={duration}
                      currentViewerId={viewer.viewerId || undefined}
                      onBookmarkClick={(bookmark) => {
                        if (playerRef.current) {
                          playerRef.current.currentTime = bookmark.timestampSeconds;
                        }
                      }}
                    />
                  )}
                </StreamPlayer>
              )}

              <SeekHoldHint />

              {/* Bookmark controls removed — bookmarks accessed via drawer (right-edge tab / portrait tab / mobile bottom sheet) */}

              {/* Real-time bookmark toast notifications (portrait) */}
              {bookmarkToasts.toasts.length > 0 && (
                <BookmarkToast
                  toasts={bookmarkToasts.toasts}
                  onJumpTo={(timestampSeconds) => {
                    if (playerRef.current) {
                      playerRef.current.currentTime = timestampSeconds;
                    }
                  }}
                  onDismiss={bookmarkToasts.dismissToast}
                />
              )}

              {/* Admin broadcast overlay (portrait) */}
              {chatV2.latestBroadcast && (
                <AdminBroadcast
                  message={chatV2.latestBroadcast.message}
                  onDismiss={() => chatV2.setLatestBroadcast(null)}
                />
              )}
              {chatV2.latestGameEvent && (
                <GameEventToast
                  event={chatV2.latestGameEvent}
                  homeTeamName={scoreboardData.homeTeam.name}
                  awayTeamName={scoreboardData.awayTeam.name}
                  onDismiss={() => chatV2.setLatestGameEvent(null)}
                />
              )}
            </div>
          }

          // Scoreboard
          homeTeam={scoreboardData.homeTeam}
          awayTeam={scoreboardData.awayTeam}
          period={scoreboardData.period}
          time={scoreboardData.time}
          sportId={scoreboardData.sportId ?? bootstrap?.sport}
          scoreboardEnabled={bootstrap?.scoreboardEnabled ?? false}
          scoreboardEditable={scoreboardEditable}
          onScoreUpdate={commitScore}
          crowdsource={overlayCrowdsource}

          // Chat
          chatContent={
            showGuestNamePrompt ? (
              <div className="flex-1 flex items-center justify-center p-4">
                <GuestNamePrompt 
                  slug={bootstrap?.slug ?? ''} 
                  onSubmit={handleGuestNameSubmit}
                  error={guestNameError}
                  data-testid="guest-name-prompt-portrait"
                />
              </div>
            ) : viewer.isUnlocked ? (
              <Chat
                messages={chatMessages}
                onSend={sendChat}
                currentUserId={chatV2.currentUserId}
                mode="embedded"
                title=""
                isLoading={chatV2.isLoading}
                disabled={!chatV2.isConnected}
                emptyMessage="No messages yet. Be the first to chat!"
                variant="twitch"
                className="h-full"
                data-testid="chat-portrait"
                reporting={reporting}
                unsentMessage={unsentChat}
                onUnsentMessageShown={clearUnsentChat}
                hideScoringEvents={!!bootstrap?.allowViewerReporting && !!bootstrap?.scoreboardEnabled}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-4">
                <p className="text-sm text-[var(--fv-color-text-muted)] mb-3">Register to join the chat</p>
                <TouchButton
                  onClick={() => askForName('chat')}
                  variant="primary"
                  size="sm"
                  data-testid="btn-portrait-register"
                >
                  Join Chat
                </TouchButton>
              </div>
            )
          }
          chatMessageCount={chatV2.messages.length}
          chatEnabled={bootstrap?.chatEnabled ?? false}

          // Bookmarks
          bookmarkContent={
            viewer.isUnlocked && viewer.viewerId && bootstrap?.slug ? (
              <BookmarkPanel
                isOpen={true}
                onClose={() => setPortraitActiveTab('chat')}
                directStreamId={bootstrap.slug}
                viewerId={viewer.viewerId}
                mode="inline"
                onSeek={(timeSeconds) => {
                  if (playerRef.current) {
                    playerRef.current.currentTime = timeSeconds;
                  }
                }}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center p-4">
                <p className="text-sm text-[var(--fv-color-text-muted)]">Register to use bookmarks</p>
              </div>
            )
          }
          bookmarkCount={bookmarkMarkers.bookmarks.length}
          bookmarksAvailable={!!viewer.isUnlocked && !!viewer.viewerId}

          // Plays tab
          playsAvailable={!!bootstrap?.allowViewerReporting && !!bootstrap?.scoreboardEnabled}
          playsContent={
            bootstrap?.slug && bootstrap?.sport ? (
              <PlayByPlayFeed
                slug={bootstrap.slug}
                sportId={bootstrap.sport || 'generic'}
                homeTeamName={scoreboardData.homeTeam.name || 'Home'}
                awayTeamName={scoreboardData.awayTeam.name || 'Away'}
                latestEvent={chatV2.latestGameEvent}
              />
            ) : undefined
          }

          // The team schedule watches for a lone live game; its tab opens the schedule page
          scheduleContent={
            children ? <ScheduleSlotProvider report={portraitSchedule.report}>{children}</ScheduleSlotProvider> : undefined
          }
          scheduleHref={portraitSchedule.scheduleHref}

          // Tab control
          activeTab={portraitActiveTab}
          onTabChange={setPortraitActiveTab}
        />

        {/* Modals that must render outside the layout */}
        {bootstrap?.paywallEnabled && (
          <PaywallModal
            slug={bootstrap.slug}
            isOpen={paywall.showPaywall}
            onClose={paywall.closePaywall}
            onSuccess={() => {
              paywall.markAsPaid(bootstrap.slug);
              unlockStreamAfterPurchase(bootstrap.slug);
            }}
            priceInCents={bootstrap.priceInCents || 0}
            paywallScope={bootstrap.paywallScope}
            paywallMessage={bootstrap.paywallMessage}
            allowSavePayment={bootstrap.allowSavePayment}
            paymentsReady={bootstrap.paymentsReady}
            seasonPass={bootstrap.seasonPass}
          />
        )}

        <ClockEditSheet
          isOpen={clockSheetOpen}
          currentTime={scoreboardData.time}
          clockRunning={scoreboardData.clockRunning}
          onToggleRunning={toggleClock}
          onSave={saveClock}
          onClose={() => setClockSheetOpen(false)}
        />
        <HalfEditSheet
          isOpen={halfSheetOpen}
          sportId={scoreboardData.sportId ?? bootstrap?.sport ?? 'soccer'}
          onSave={savePeriod}
          onClose={() => setHalfSheetOpen(false)}
        />
        {reporting && (
          <ReportEventSheet
            isOpen={overlayReport !== null}
            onClose={() => setOverlayReport(null)}
            sportId={reporting.sportId}
            homeTeamName={reporting.homeTeamName}
            awayTeamName={reporting.awayTeamName}
            onReport={reporting.onReport}
            category={overlayReport?.category}
            preselectedTeam={overlayReport?.team}
          />
        )}

        <ViewerAuthModal
          isOpen={showViewerAuthModal}
          onClose={() => setShowViewerAuthModal(false)}
          onRegister={handleJoinSubmit}
          isLoading={viewer.isLoading}
          error={joinSheet.error}
          nameOnly={allowNameOnly}
          title={joinSheet.title}
          description={joinSheet.description}
          submitLabel={joinSheet.submitLabel}
          defaultEmail={globalAuth.viewerEmail || ''}
          defaultName={allowNameOnly ? savedGuestName(pageSlug) || '' : globalAuth.viewerName || ''}
        />
      </ScoreEditGate.Provider>
    );
  }

  return (
    <ScoreEditGate.Provider value={beforeScoreEdit}>
    <div className={`min-h-screen bg-gradient-to-br from-black via-gray-900 to-black flex flex-col ${config.containerClassName || ''}`}>
      <div className="flex-1 flex flex-col lg:flex-row max-w-7xl mx-auto w-full gap-4 p-4">
        {/* Main Content */}
        <div className="flex-1 flex flex-col">
          {/* Header - Enhanced with gradient and backdrop blur */}
          <div className={`bg-black/60 backdrop-blur-md border-b border-white/10 p-4 rounded-t-lg shadow-2xl ${config.headerClassName || ''}`}>
            <div className="flex items-center justify-between">
              <div>
                <h1
                  className="text-2xl md:text-3xl font-bold text-white mb-2 tracking-tight"
                  data-testid="heading-stream-title"
                >
                  {bootstrap?.title?.trim() || config.title}
                </h1>
                <div className="flex items-center gap-3">
                  {config.subtitle && <p className="text-gray-400 text-sm">{config.subtitle}</p>}
                  {viewerCount.count > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-gray-400" data-testid="viewer-count">
                      <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                      {viewerCount.count} watching
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 md:gap-3">
                {globalAuth.isAuthenticated && <ViewerIdentityBar />}
                {config.enableFontSize && (
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400 text-sm hidden md:inline">Text:</span>
                    {(['small', 'medium', 'large'] as FontSize[]).map((size) => (
                      <TouchButton
                        key={size}
                        onClick={() => handleFontSizeChange(size)}
                        size="sm"
                        variant={fontSize === size ? 'primary' : 'secondary'}
                        className={`transition-all ${
                          fontSize === size
                            ? 'ring-2 ring-blue-500/50 shadow-lg shadow-blue-500/20'
                            : 'hover:border-white/40'
                        }`}
                      >
                        {size[0].toUpperCase()}
                      </TouchButton>
                    ))}
                  </div>
                )}
                {!isEditing && ownerAdminToken && (
                  <TouchButton
                    onClick={() => setIsEditing(true)}
                    size="sm"
                    variant="secondary"
                    className="shadow-lg border border-white/20 hover:border-white/40 transition-all"
                    data-testid="btn-open-admin-panel"
                  >
                    Admin Panel
                  </TouchButton>
                )}
              </div>
            </div>
          </div>

          {/* News from FieldView (dismissible, above everything) */}
          {platformNews.banner && (
            <PlatformAnnouncementBanner
              id={platformNews.banner.id}
              message={platformNews.banner.message}
              onDismiss={platformNews.dismiss}
            />
          )}

          {/* Welcome message banner (dismissible, above video) */}
          {!!bootstrap?.welcomeMessage?.trim() && !welcomeBannerDismissed && bootstrap?.slug && (
            <WelcomeMessageBanner
              message={bootstrap.welcomeMessage}
              slug={bootstrap.slug}
              onDismiss={() => setWelcomeBannerDismissed(true)}
            />
          )}

          {/* Edit Form - Use AdminPanel */}
          {isEditing && (
            <div className="bg-card border-b border-border p-4">
              <div className="max-w-2xl mx-auto">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-white font-medium">Stream Settings</h2>
                  <button
                    onClick={() => setIsEditing(false)}
                    className="text-muted-foreground hover:text-white text-sm"
                    data-testid="btn-close-edit"
                  >
                    Close ✕
                  </button>
                </div>
                <AdminPanel
                  slug={bootstrap?.slug || ''}
                  parentSlug={bootstrap?.parentSlug} // 🆕 For DirectStreamEvents
                  initialSettings={{
                    streamUrl: bootstrap?.streamUrl,
                    chatEnabled: bootstrap?.chatEnabled,
                    paywallEnabled: bootstrap?.paywallEnabled,
                    priceInCents: bootstrap?.priceInCents,
                    paywallMessage: bootstrap?.paywallMessage,
                    allowSavePayment: bootstrap?.allowSavePayment,
                    scoreboardEnabled: bootstrap?.scoreboardEnabled,
                    homeTeamName:
                      (bootstrap?.scoreboardEnabled ? scoreboardData.homeTeam.name : null) ||
                      bootstrap?.scoreboardHomeTeam ||
                      undefined,
                    awayTeamName:
                      (bootstrap?.scoreboardEnabled ? scoreboardData.awayTeam.name : null) ||
                      bootstrap?.scoreboardAwayTeam ||
                      undefined,
                    homeJerseyColor:
                      (bootstrap?.scoreboardEnabled ? scoreboardData.homeTeam.color : null) ||
                      bootstrap?.scoreboardHomeColor ||
                      undefined,
                    awayJerseyColor:
                      (bootstrap?.scoreboardEnabled ? scoreboardData.awayTeam.color : null) ||
                      bootstrap?.scoreboardAwayColor ||
                      undefined,
                    allowViewerScoreEdit: bootstrap?.allowViewerScoreEdit,
                    allowViewerNameEdit: bootstrap?.allowViewerNameEdit,
                    allowViewerReporting: bootstrap?.allowViewerReporting,
                    eventConfirmThreshold: bootstrap?.eventConfirmThreshold,
                    sport: bootstrap?.sport,
                    allowAnonymousChat: bootstrap?.allowAnonymousChat,
                    allowAnonymousScoreEdit: bootstrap?.allowAnonymousScoreEdit,
                    welcomeMessage: bootstrap?.welcomeMessage ?? undefined,
                    scheduledStartAt: bootstrap?.scheduledStartAt,
                    sendReminders: bootstrap?.sendReminders,
                    reminderMinutes: bootstrap?.reminderMinutes,
                  }}
                  onAuthSuccess={(jwt, viewerInfo) => {
                    setAdminJwt(jwt);
                    setIsAdmin(true);
                    // Auto-login admin as viewer for chat + scoreboard
                    if (viewerInfo) {
                      viewer.setExternalIdentity(viewerInfo);
                    }
                  }}
                />
                
                {/* Social Producer Panel */}
                <div className="mt-6">
                  <SocialProducerPanel
                    slug={bootstrap?.slug || ''}
                    isAdmin={isAdmin}
                    adminJwt={adminJwt || undefined}
                  />
                </div>

                {/* Viewer Analytics Panel */}
                <div className="mt-6">
                  <ViewerAnalyticsPanel slug={bootstrap?.slug || ''} />
                </div>
              </div>
            </div>
          )}

          {/* Scoreboard Overlay (non-fullscreen) */}
          {!isFullscreen && bootstrap?.scoreboardEnabled && (
            <>
              {/* Mobile: Floating compact scoreboard at top */}
              {scoreboardPosition === 'floating' ? (
                <div
                  className={cn(
                    'fixed top-2 left-2 right-2 z-30',
                    'bg-black/85 backdrop-blur-md',
                    'border border-white/20',
                    'rounded-lg shadow-2xl',
                    'px-3 py-2'
                  )}
                  data-testid="scoreboard-panel"
                  role="region"
                  aria-label="Scoreboard"
                >
                  <Scoreboard
                    homeTeam={scoreboardData.homeTeam}
                    awayTeam={scoreboardData.awayTeam}
                    period={scoreboardData.period}
                    time={scoreboardData.time}
                    mode="minimal"
                    editable={scoreboardEditable}
                    onChangeHalf={openHalfSheet}
                    onScoreUpdate={commitScore}
                    data-testid="scoreboard-v2"
                  />
                </div>
              ) : (
                <>
                  {/* Tablet/Desktop: Collapsible left-edge sidebar */}
                  {/* Collapsed: Left-edge tab */}
                  {scoreboardPanel.isCollapsed && (
                    <EdgeScoreTab
                      homeTeam={scoreboardData.homeTeam}
                      awayTeam={scoreboardData.awayTeam}
                      editable={scoreboardEditable}
                      onCommit={commitScore}
                      onExpand={scoreboardPanel.toggle}
                    />
                  )}

                  {/* Expanded Scoreboard Panel */}
                  {!scoreboardPanel.isCollapsed && (
                  <div
                    className={cn(
                      'fixed left-0 top-1/2 -translate-y-1/2 z-30',
                      isTablet ? 'w-[min(320px,40vw)]' : 'w-[320px]',
                      'bg-black/90 backdrop-blur-md',
                      'border-r-2 border-white/20',
                      'rounded-r-lg shadow-2xl shadow-blue-500/10',
                      'transition-transform duration-300 ease-in-out',
                      'p-4'
                    )}
                    data-testid="scoreboard-panel"
                    role="dialog"
                    aria-modal="false"
                    aria-label="Scoreboard panel"
                  >
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-lg font-bold text-white">Scoreboard</h3>
                        <button
                          type="button"
                          className="text-white/70 hover:text-white hover:bg-white/10 p-1 rounded transition-colors"
                          onClick={scoreboardPanel.toggle}
                          aria-label="Collapse scoreboard"
                          data-testid="btn-collapse-scoreboard"
                        >
                          <div className="text-lg">&larr;</div>
                        </button>
                      </div>

                      <Scoreboard
                        homeTeam={scoreboardData.homeTeam}
                        awayTeam={scoreboardData.awayTeam}
                        period={scoreboardData.period}
                        time={scoreboardData.time}
                        mode="sidebar"
                        editable={scoreboardEditable}
                        onChangeHalf={openHalfSheet}
                        onScoreUpdate={commitScore}
                        data-testid="scoreboard-v2"
                      />
                      <ScoreboardChangeList
                        changes={scoreHistory.changes}
                        homeName={scoreboardData.homeTeam.name}
                        awayName={scoreboardData.awayTeam.name}
                      />

                      {(scoreboardData.error || scoreboardData.saveError) && (
                        <div className="mt-4 p-3 bg-destructive/20 text-destructive rounded-lg text-sm" data-testid="scoreboard-error">
                          {scoreboardData.saveError || scoreboardData.error}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* Paywall Modal */}
          {bootstrap?.paywallEnabled && (
            <PaywallModal
              slug={bootstrap.slug}
              isOpen={paywall.showPaywall}
              onClose={paywall.closePaywall}
              onSuccess={() => {
                // Mark as paid in localStorage and close modal
                paywall.markAsPaid(bootstrap.slug);

                // Stream URL is gated server-side; fetch the now-entitled URL
                // (verify-access) instead of the withheld bootstrap value.
                console.log('[DirectStream] Payment successful, unlocking stream URL');
                unlockStreamAfterPurchase(bootstrap.slug);
              }}
              priceInCents={bootstrap.priceInCents || 0}
              paywallScope={bootstrap.paywallScope}
              paywallMessage={bootstrap.paywallMessage}
              allowSavePayment={bootstrap.allowSavePayment}
              paymentsReady={bootstrap.paymentsReady}
              seasonPass={bootstrap.seasonPass}
            />
          )}

          {/* Video Player Container - Enhanced with shadow */}
          <div className="flex-1 flex flex-col items-center justify-center">
            <div
              ref={containerRef}
              className="relative w-full aspect-video bg-gradient-to-br from-gray-900 to-black rounded-lg overflow-hidden shadow-2xl border border-white/15"
              style={{ minHeight: isMobile ? '200px' : isTablet ? '300px' : '400px' }}
            >
              {/* Paywall Blocker Overlay */}
              {isPaywallBlocked && paywallChecked && bootstrap && (
                <div 
                  className="absolute inset-0 flex items-center justify-center z-30 bg-gradient-to-br from-gray-900/95 to-black/95 backdrop-blur-sm"
                  data-testid="paywall-blocker"
                >
                  <div className="text-center text-white max-w-md mx-auto px-4">
                    {/* Lock icon */}
                    <div className="mb-6 relative">
                      <div className="w-20 h-20 mx-auto bg-gradient-to-br from-amber-600/20 to-amber-900/20 rounded-full flex items-center justify-center shadow-2xl border border-amber-500/30">
                        <svg className="w-10 h-10 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                      </div>
                      {/* Subtle glow effect */}
                      <div className="absolute inset-0 w-20 h-20 mx-auto bg-amber-500/10 rounded-full blur-xl" />
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold mb-3 tracking-tight">Premium Stream</h2>
                    <p className="text-gray-400 text-sm md:text-base mb-2">
                      {bootstrap.paywallMessage || 'This stream requires payment to watch.'}
                    </p>
                    <p className="text-xl font-bold text-amber-400 mb-6">
                      ${((bootstrap.priceInCents || 0) / 100).toFixed(2)}
                    </p>
                    {bootstrap.paywallScope === 'game' && (
                      <p className="text-xs text-gray-400 -mt-4 mb-6" data-testid="paywall-scope-inline">This game only</p>
                    )}
                    {bootstrap.paymentsReady === false ? (
                      <p
                        data-testid="error-payments-unavailable"
                        className="text-sm text-amber-200/90"
                        role="alert"
                      >
                        Payments not yet available for this stream
                      </p>
                    ) : (
                      <TouchButton
                        onClick={paywall.openPaywall}
                        variant="primary"
                        className="bg-amber-500 hover:bg-amber-600 shadow-2xl shadow-amber-500/20 hover:shadow-amber-500/40 transition-shadow"
                        data-testid="btn-unlock-stream"
                      >
                        Unlock Stream
                      </TouchButton>
                    )}
                  </div>
                </div>
              )}

              {status === 'incoming' && !isEditing && (
                <div className="absolute inset-0 flex items-center justify-center z-20" data-testid="incoming-overlay">
                  <div className="text-center text-white max-w-md mx-auto px-4">
                    <div className="mb-6 relative">
                      <div className="w-20 h-20 mx-auto bg-gradient-to-br from-blue-600/30 to-blue-900/30 rounded-full flex items-center justify-center shadow-2xl animate-pulse">
                        <svg className="w-10 h-10 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <div className="absolute inset-0 w-20 h-20 mx-auto bg-blue-500/10 rounded-full blur-xl animate-pulse" />
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold mb-3 tracking-tight">Stream Starting Soon</h2>
                    <p className="text-gray-400 text-sm md:text-base mb-4">We&apos;re connecting to the live feed. This page will auto-update.</p>
                    {bootstrap?.scheduledStartAt && (
                      <p className="text-blue-400 text-sm">Scheduled: {new Date(bootstrap.scheduledStartAt).toLocaleString()}</p>
                    )}
                  </div>
                </div>
              )}

              {status === 'offline' && !isEditing && (
                <div className="absolute inset-0 flex items-center justify-center z-20" data-testid="offline-overlay">
                  <div className="text-center text-white max-w-md mx-auto px-4">
                    {/* Animated icon */}
                    <div className="mb-6 relative">
                      <div className="w-20 h-20 mx-auto bg-gradient-to-br from-gray-700 to-gray-900 rounded-full flex items-center justify-center shadow-2xl animate-pulse">
                        <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                      </div>
                      {/* Subtle glow effect */}
                      <div className="absolute inset-0 w-20 h-20 mx-auto bg-blue-500/10 rounded-full blur-xl animate-pulse" />
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold mb-3 tracking-tight">No game right now</h2>
                    <p className="text-gray-400 text-sm md:text-base mb-6">No stream URL configured yet</p>
                    {ownerAdminToken && bootstrap?.slug && (
                      <CoachLiveStreamOffer
                        slug={bootstrap.slug}
                        adminToken={ownerAdminToken}
                        onAttached={() => window.location.reload()}
                      />
                    )}
                    {bootstrap?.scheduledStartAt && (
                      <p className="text-blue-400 text-sm mb-4">
                        Scheduled: {new Date(bootstrap.scheduledStartAt).toLocaleString()}
                      </p>
                    )}
                    <div className="flex items-center gap-3 justify-center flex-wrap">
                      {ownerAdminToken && (
                      <TouchButton
                        onClick={() => setIsEditing(true)}
                        variant="primary"
                        className="shadow-2xl shadow-blue-500/20 hover:shadow-blue-500/40 transition-shadow"
                        data-testid="btn-set-stream"
                      >
                        Open Admin Panel
                      </TouchButton>
                      )}
                      {bootstrap?.scheduledStartAt && !showNotifyMe && (
                        <button
                          onClick={() => setShowNotifyMe(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600/80 hover:bg-blue-500 rounded-lg text-sm font-medium text-white transition-colors"
                          data-testid="btn-notify-me-landscape"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                          </svg>
                          Notify Me
                        </button>
                      )}
                    </div>
                    {showNotifyMe && bootstrap?.scheduledStartAt && (
                      <div className="mt-4 max-w-[300px] mx-auto">
                        <NotifyMeForm
                          slug={bootstrap.slug}
                          apiBase={API_URL}
                          viewerEmail={globalAuth.viewerEmail}
                          viewerIdentityId={globalAuth.viewerIdentityId}
                          viewerName={globalAuth.viewerName}
                          onViewerCreated={(viewerId, email) => {
                            globalAuth.setViewerAuth({
                              viewerIdentityId: viewerId,
                              email,
                            });
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {status === 'error' && !isEditing && (
                <div className="absolute inset-0 flex items-center justify-center z-20" data-testid="error-overlay">
                  <div className="text-center text-white max-w-md mx-auto px-4">
                    {/* Animated error icon */}
                    <div className="mb-6 relative">
                      <div className="w-20 h-20 mx-auto bg-gradient-to-br from-red-900/50 to-red-950/50 rounded-full flex items-center justify-center shadow-2xl animate-pulse">
                        <svg className="w-10 h-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      {/* Subtle glow effect */}
                      <div className="absolute inset-0 w-20 h-20 mx-auto bg-red-500/10 rounded-full blur-xl animate-pulse" />
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold mb-3 tracking-tight">Unable to Load Stream</h2>
                    <p className="text-gray-400 text-sm md:text-base mb-6">Please check the stream URL and try again</p>
                    {ownerAdminToken && (
                    <TouchButton
                      onClick={() => setIsEditing(true)}
                      variant="primary"
                      className="shadow-2xl shadow-red-500/20 hover:shadow-red-500/40 transition-shadow"
                      data-testid="btn-update-stream"
                    >
                      Open Admin Panel
                    </TouchButton>
                    )}
                  </div>
                </div>
              )}

              {status === 'loading' && bootstrap?.streamUrl && !mediaReady && (
                <div className="absolute inset-0 flex items-center justify-center z-10 bg-gradient-to-br from-black/80 via-gray-900/80 to-black/80 backdrop-blur-sm pointer-events-none" data-testid="loading-overlay">
                  <div className="text-center text-white">
                    {/* Animated loading spinner */}
                    <div className="mb-6">
                      <div className="w-16 h-16 mx-auto border-4 border-gray-700 border-t-blue-500 rounded-full animate-spin" data-testid="loading-spinner" />
                    </div>
                    <h2 className="text-xl md:text-2xl font-bold mb-2 tracking-tight">Loading stream...</h2>
                    <p className="text-gray-400 text-sm animate-pulse">Please wait</p>
                  </div>
                </div>
              )}

              {/* Unmount on error so Mux's built-in error chrome is not a second "Unable to Load" */}
              {streamUrl && !isPaywallBlocked && status !== 'error' && (
                <StreamPlayer
                  src={streamUrl}
                  streamProvider={bootstrap?.streamProvider}
                  muxPlaybackId={bootstrap?.muxPlaybackId}
                  streamType={bootstrap?.muxStreamType}
                  playerRef={playerRef}
                  onStatusChange={handlePlayerStatus}
                  onTimeUpdate={setCurrentTime}
                  onDurationChange={setDuration}
                  className="absolute inset-0 w-full h-full"
                  metadata={{
                    video_title: bootstrap?.title ?? config.title,
                    player_name: 'FieldView.Live',
                  }}
                >
                  {bootstrap?.scoreboardEnabled && (
                    <MiniScoreOverlay
                      homeTeam={scoreboardData.homeTeam}
                      awayTeam={scoreboardData.awayTeam}
                      period={scoreboardData.period}
                      time={scoreboardData.time}
                      sportId={scoreboardData.sportId ?? bootstrap?.sport}
                      crowdsource={overlayCrowdsource}
                      onEditClock={scoreboardEditable ? openClockSheet : undefined}
                      onEditPeriod={scoreboardEditable ? openHalfSheet : undefined}
                      onCommitScore={scoreboardEditable ? commitScore : undefined}
                    />
                  )}
                  {/* Bookmark markers overlaid on the timeline */}
                  {bookmarkMarkers.bookmarks.length > 0 && duration > 0 && (
                    <BookmarkMarkers
                      bookmarks={bookmarkMarkers.bookmarks}
                      duration={duration}
                      currentViewerId={viewer.viewerId || undefined}
                      onBookmarkClick={(bookmark) => {
                        if (playerRef.current) {
                          playerRef.current.currentTime = bookmark.timestampSeconds;
                        }
                      }}
                    />
                  )}
                </StreamPlayer>
              )}

              <SeekHoldHint />

              {/* Bookmark controls removed — bookmarks accessed via drawer (right-edge tab / portrait tab / mobile bottom sheet) */}

              {/* Real-time bookmark toast notifications */}
              {bookmarkToasts.toasts.length > 0 && (
                <BookmarkToast
                  toasts={bookmarkToasts.toasts}
                  onJumpTo={(timestampSeconds) => {
                    if (playerRef.current) {
                      playerRef.current.currentTime = timestampSeconds;
                    }
                  }}
                  onDismiss={bookmarkToasts.dismissToast}
                />
              )}

              {/* Admin broadcast overlay (landscape) */}
              {chatV2.latestBroadcast && (
                <AdminBroadcast
                  message={chatV2.latestBroadcast.message}
                  onDismiss={() => chatV2.setLatestBroadcast(null)}
                />
              )}
              {chatV2.latestGameEvent && (
                <GameEventToast
                  event={chatV2.latestGameEvent}
                  homeTeamName={scoreboardData.homeTeam.name}
                  awayTeamName={scoreboardData.awayTeam.name}
                  onDismiss={() => chatV2.setLatestGameEvent(null)}
                />
              )}

              {/* v2 Panels work in both normal and fullscreen modes */}
              {/* Legacy fullscreen overlays deprecated - removed MobileControlBar, FullscreenChatOverlay, CollapsibleScoreboardOverlay */}
            </div>

            {/* Footer */}
            <div className="mt-4 text-center text-muted-foreground text-xs">
              <p>
                Powered by FieldView.Live • Share:{' '}
                <strong>{config.sharePath}</strong>
              </p>
              {/* Keyboard shortcuts: Only show on non-touch devices */}
              {!isFullscreen && !isTouch && (
                <p className="mt-2">
                  💡 Press <kbd className="px-2 py-1 bg-secondary rounded text-secondary-foreground">F</kbd> for fullscreen
                  {bootstrap?.chatEnabled && (
                    <>, <kbd className="px-2 py-1 bg-secondary rounded text-secondary-foreground">C</kbd> to collapse/expand chat</>
                  )}
                  {bootstrap?.scoreboardEnabled && (
                    <>, <kbd className="px-2 py-1 bg-secondary rounded text-secondary-foreground">S</kbd> to collapse/expand scoreboard</>
                  )}
                  {viewer.isUnlocked && (
                    <>, <kbd className="px-2 py-1 bg-secondary rounded text-secondary-foreground">B</kbd> for bookmarks</>
                  )}
                </p>
              )}
              {/* Touch-friendly hint */}
              {!isFullscreen && isTouch && (
                <p className="mt-2" data-testid="hint-seek-hold">
                  💡 Hold the video 2s to skip • Tap 📊 for score • Tap 💬 to chat
                </p>
              )}
            </div>
          </div>

          {/* Custom children content */}
          {children}
        </div>

        {/* Bookmark Panel - Collapsible right-edge sidebar (non-portrait, non-mobile) */}
        {!isPortrait && !isMobile && viewer.isUnlocked && viewer.viewerId && bootstrap?.slug && (
          <>
            {/* Collapsed: Right-edge tab (positioned above chat) */}
            {bookmarkPanel.isCollapsed && (
              <button
                type="button"
                data-testid="bookmark-collapsed-tab"
                className={cn(
                  'fixed right-0 top-[30%] -translate-y-1/2 z-30',
                  'w-12 py-4',
                  'bg-black/80 backdrop-blur-md',
                  'border-l-2 border-white/20',
                  'rounded-l-lg',
                  'shadow-2xl shadow-amber-500/10',
                  'cursor-pointer pointer-events-auto',
                  'hover:bg-black/90 hover:w-14 hover:border-white/40 hover:shadow-amber-500/30',
                  'transition-all duration-300',
                  'flex flex-col items-center gap-2',
                  'group'
                )}
                onClick={bookmarkPanel.toggle}
                aria-label="Expand bookmarks"
              >
                <div className="text-white/60 text-xs font-bold group-hover:text-white/90 transition-colors">&larr;</div>
                <svg className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                </svg>
                {bookmarkMarkers.bookmarks.length > 0 && (
                  <Badge count={bookmarkMarkers.bookmarks.length} max={9} color="warning" />
                )}
              </button>
            )}

            {/* Expanded: Full sidebar panel */}
            {!bookmarkPanel.isCollapsed && (
              <div
                className={cn(
                  'fixed right-0 top-[30%] -translate-y-1/2 z-30',
                  isTablet ? 'w-[min(360px,45vw)]' : 'w-[360px]',
                  'max-h-[60vh]',
                  'bg-black/95 backdrop-blur-md',
                  'border-l-2 border-white/20',
                  'rounded-l-lg shadow-2xl shadow-amber-500/10',
                  'flex flex-col',
                  'transition-transform duration-300 ease-in-out'
                )}
                data-testid="bookmark-panel"
                role="dialog"
                aria-modal="false"
                aria-label="Bookmarks panel"
              >
                {/* Header with collapse button */}
                <div className="p-4 border-b border-white/10 flex items-center justify-between relative">
                  <button
                    onClick={bookmarkPanel.toggle}
                    className="absolute -left-10 top-2 w-8 h-8 bg-black/95 backdrop-blur-sm border border-white/10 rounded-l-lg flex items-center justify-center text-white/80 hover:text-white hover:bg-black transition-colors"
                    data-testid="btn-collapse-bookmark-panel"
                    aria-label="Collapse bookmarks"
                  >
                    <span className="text-xs font-bold">&rarr;</span>
                  </button>
                  <h3 className="text-lg font-bold text-white">Bookmarks</h3>
                  {bookmarkMarkers.bookmarks.length > 0 && (
                    <Badge count={bookmarkMarkers.bookmarks.length} max={9} color="warning" />
                  )}
                </div>
                <BookmarkPanel
                  isOpen={true}
                  onClose={bookmarkPanel.collapse}
                  directStreamId={bootstrap.slug}
                  viewerId={viewer.viewerId}
                  onSeek={(timeSeconds) => {
                    if (playerRef.current) {
                      playerRef.current.currentTime = timeSeconds;
                    }
                  }}
                  mode="inline"
                />
              </div>
            )}
          </>
        )}

        {/* Bookmark Panel - Mobile landscape only (bottom sheet). Portrait uses tab content in PortraitStreamLayout. */}
        {isMobile && !isPortrait && viewer.isUnlocked && viewer.viewerId && bootstrap?.slug && (
          <BookmarkPanel
            isOpen={!bookmarkPanel.isCollapsed}
            onClose={bookmarkPanel.collapse}
            directStreamId={bootstrap.slug}
            viewerId={viewer.viewerId}
            isMobile={true}
            onSeek={(timeSeconds) => {
              if (playerRef.current) {
                playerRef.current.currentTime = timeSeconds;
              }
            }}
          />
        )}

        {/* Chat Panel - Responsive: BottomSheet on mobile, sidebar on tablet/desktop */}
        {!isFullscreen && bootstrap?.chatEnabled && (
          <>
            {chatPosition === 'bottom-sheet' ? (
              <>
                {/* Mobile: Floating chat toggle button */}
                <button
                  type="button"
                  data-testid="btn-mobile-chat-toggle"
                  className={cn(
                    'fixed bottom-4 right-4 z-40',
                    'w-14 h-14 rounded-full',
                    'bg-green-600 shadow-lg shadow-green-500/30',
                    'flex items-center justify-center',
                    'active:scale-95 transition-transform'
                  )}
                  onClick={() => setIsMobileChatOpen(prev => !prev)}
                  aria-label={isMobileChatOpen ? 'Close chat' : 'Open chat'}
                >
                  <span className="text-2xl">{isMobileChatOpen ? '✕' : '💬'}</span>
                  {!isMobileChatOpen && chat.messages.length > 0 && (
                    <span className="absolute -top-1 -right-1">
                      <Badge count={chat.messages.length} max={9} color="error" />
                    </span>
                  )}
                  {chat.isConnected && !isMobileChatOpen && (
                    <span className="absolute top-0 right-0 w-3 h-3 bg-green-400 rounded-full border-2 border-green-600" />
                  )}
                </button>

                {/* Mobile: Chat BottomSheet */}
                <BottomSheet
                  isOpen={isMobileChatOpen}
                  onClose={() => setIsMobileChatOpen(false)}
                  snapPoints={[0.5, 0.85]}
                  initialSnap={0}
                  enableDrag
                  aria-labelledby="mobile-chat-title"
                >
                  {/* Header */}
                  <div className="flex items-center gap-2 mb-3 -mt-2">
                    <h2 id="mobile-chat-title" className="text-white font-bold text-base">Live Chat</h2>
                    {chat.isConnected ? (
                      <span className="flex items-center gap-1 text-green-400 text-xs" data-testid="chat-status-live">
                        <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />
                        Live
                      </span>
                    ) : (
                      <span className="text-muted-foreground text-xs" data-testid="chat-status-connecting">Connecting...</span>
                    )}
                  </div>

                  {/* Guest name bar (compact for mobile) */}
                  {viewer.isUnlocked && isAnonymousViewer && (
                    <div className="px-2 py-1.5 mb-2 rounded bg-amber-900/20 flex items-center justify-between text-xs" data-testid="guest-name-bar">
                      {isEditingGuestName ? (
                        <form
                          className="flex flex-wrap items-center gap-2 w-full"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const input = e.currentTarget.elements.namedItem('guestName') as HTMLInputElement;
                            if (input.value.trim()) handleChangeGuestName(input.value);
                          }}
                          data-testid="form-guest-name"
                        >
                          <input name="guestName" type="text" defaultValue={guestDisplayName || ''} maxLength={50} autoFocus className="flex-1 bg-black/40 border border-amber-600/50 rounded px-2 py-1 min-h-[44px] text-white text-sm" placeholder="Enter your name" data-testid="input-guest-name" aria-label="Guest display name" />
                          <button type="submit" className="text-amber-400 hover:text-amber-300 font-medium" data-testid="btn-guest-name-save">Save</button>
                          <button type="button" onClick={() => { setIsEditingGuestName(false); setGuestNameError(null); }} className="text-gray-400 hover:text-gray-300" data-testid="btn-guest-name-cancel">Cancel</button>
                          {guestNameError && <p role="alert" className="w-full text-red-300" data-testid="error-guest-name-change">{guestNameError}</p>}
                        </form>
                      ) : (
                        <>
                          <span className="text-amber-200/80">Chatting as <strong className="text-amber-300">{guestDisplayName || 'Guest'}</strong></span>
                          <button onClick={() => setIsEditingGuestName(true)} className="text-amber-400 hover:text-amber-300 underline" data-testid="btn-guest-change-name" aria-label="Change guest name">Change name</button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Chat content */}
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden -mx-6 pb-[env(safe-area-inset-bottom,0px)]">
                    {showGuestNamePrompt ? (
                      <div className="flex-1 flex items-center justify-center p-6">
                        <GuestNamePrompt 
                          slug={bootstrap.slug} 
                          onSubmit={handleGuestNameSubmit}
                          error={guestNameError}
                          data-testid="guest-name-prompt-mobile"
                        />
                      </div>
                    ) : viewer.isUnlocked ? (
                      <Chat
                        messages={chatMessages}
                        onSend={sendChat}
                        currentUserId={chatV2.currentUserId}
                        mode="embedded"
                        title=""
                        isLoading={chatV2.isLoading}
                        disabled={!chatV2.isConnected}
                        emptyMessage="No messages yet. Be the first to chat!"
                        variant="twitch"
                        className="h-full"
                        data-testid="chat-panel-v2"
                        reporting={reporting}
                        unsentMessage={unsentChat}
                        onUnsentMessageShown={clearUnsentChat}
                      />
                    ) : (
                      <div className="flex-1 flex flex-col">
                        <div className="flex-1 overflow-y-auto p-4 space-y-2" data-testid="list-chat-messages">
                          {chat.error && (
                            <ErrorBanner message={chat.error} />
                          )}
                          {chat.messages.length === 0 ? (
                            <p className="text-center text-muted-foreground py-8 text-sm">No messages yet. Be the first to chat!</p>
                          ) : (
                            chat.messages.map((msg) => (
                              <div key={msg.id} className="p-3 bg-muted/50 rounded-lg" data-testid={`chat-msg-${msg.id}`}>
                                <div className="text-xs font-semibold text-muted-foreground mb-1">{msg.displayName}</div>
                                <div className="text-sm leading-relaxed break-words text-white">{msg.message}</div>
                              </div>
                            ))
                          )}
                        </div>
                        <div className="border-t border-outline p-4 bg-background/50">
                          {!showInlineRegistration ? (
                            <div className="space-y-3 text-center">
                              <p className="text-sm text-muted-foreground">Register your email to send messages</p>
                              <TouchButton onClick={() => setShowInlineRegistration(true)} variant="primary" data-testid="btn-open-viewer-auth" className="w-full">Register to Chat</TouchButton>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="flex items-center justify-between mb-2">
                                <h3 className="text-sm font-semibold text-white">Join the Chat</h3>
                                <button onClick={() => setShowInlineRegistration(false)} className="text-muted-foreground hover:text-white transition-colors" data-testid="btn-cancel-inline-registration" aria-label="Cancel registration"><X className="w-4 h-4" /></button>
                              </div>
                              <form onSubmit={async (e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); const dn = fd.get('displayName') as string; const em = fd.get('email') as string; if (!dn || !em) return; await handleViewerRegister(em, dn); setShowInlineRegistration(false); }} className="space-y-3" data-testid="form-viewer-register">
                                <Input name="displayName" type="text" placeholder="Your name" required className="w-full bg-background/80 border-outline text-white placeholder:text-white/50" data-testid="input-name" defaultValue={globalAuth.viewerFirstName && globalAuth.viewerLastName ? `${globalAuth.viewerFirstName} ${globalAuth.viewerLastName}` : globalAuth.viewerFirstName || ''} />
                                <Input name="email" type="email" placeholder="you@example.com" required className="w-full bg-background/80 border-outline text-white placeholder:text-white/50" data-testid="input-email" defaultValue={globalAuth.viewerEmail || ''} />
                                <TouchButton type="submit" disabled={viewer.isLoading || globalAuth.isLoading} variant="primary" className="w-full" data-testid="btn-submit-viewer-register">{viewer.isLoading || globalAuth.isLoading ? 'Registering...' : 'Register'}</TouchButton>
                                {viewer.error && (
                                  <div className="flex justify-center">
                                    <InlineError message={viewer.error} />
                                  </div>
                                )}
                              </form>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </BottomSheet>
              </>
            ) : (
              <>
                {/* Tablet/Desktop: Collapsible right-edge sidebar */}
                {chatPanel.isCollapsed && (
                  <button
                    type="button"
                    data-testid="chat-collapsed-tab"
                    className={cn(
                      'fixed right-0 top-1/2 -translate-y-1/2 z-30',
                      'w-12 py-4',
                      'bg-black/80 backdrop-blur-md',
                      'border-l-2 border-white/20',
                      'rounded-l-lg',
                      'shadow-2xl shadow-green-500/10',
                      'cursor-pointer pointer-events-auto',
                      'hover:bg-black/90 hover:w-14 hover:border-white/40 hover:shadow-green-500/30',
                      'transition-all duration-300',
                      'flex flex-col items-center gap-2',
                      'group'
                    )}
                    onClick={chatPanel.toggle}
                    aria-label="Expand chat"
                  >
                    <div className="text-white/60 text-xs font-bold group-hover:text-white/90 transition-colors">&larr;</div>
                    <div className="text-2xl group-hover:scale-110 transition-transform">💬</div>
                    {chat.messages.length > 0 && (
                      <Badge count={chat.messages.length} max={9} color="error" data-testid="chat-collapsed-badge" />
                    )}
                    {chat.isConnected && (
                      <div className="absolute -left-1 top-4 w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                    )}
                  </button>
                )}

                {!chatPanel.isCollapsed && (
                  <div
                    className={cn(
                      'fixed right-0 top-1/2 -translate-y-1/2 z-30',
                      isTablet ? 'w-[min(360px,45vw)]' : 'w-[360px]',
                      'max-h-[80vh]',
                      'bg-black/90 backdrop-blur-md',
                      'border-l-2 border-white/20',
                      'rounded-l-lg shadow-2xl shadow-green-500/10',
                      'flex flex-col',
                      'transition-transform duration-300 ease-in-out'
                    )}
                    data-testid="chat-panel"
                    role="dialog"
                    aria-modal="false"
                    aria-label="Chat panel"
                  >
                    {/* Header with collapse button */}
                    <div className="p-4 border-b border-outline flex items-center justify-between relative">
                      <button
                        onClick={chatPanel.toggle}
                        className="absolute -left-10 top-2 w-8 h-8 bg-background/95 backdrop-blur-sm border border-outline rounded-l-lg flex items-center justify-center text-white/80 hover:text-white hover:bg-background transition-colors"
                        data-testid="btn-collapse-chat"
                        aria-label="Collapse chat"
                      >
                        <span className="text-xs font-bold">&rarr;</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <h2 className="text-white font-bold text-base">Live Chat</h2>
                        {chat.isConnected ? (
                          <span className="flex items-center gap-1 text-green-400 text-xs" data-testid="chat-status-live">
                            <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />
                            Live
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs" data-testid="chat-status-connecting">Connecting...</span>
                        )}
                      </div>
                    </div>
                    {bootstrap?.allowViewerReporting && bootstrap.slug && (
                      <div className="px-4 py-2 border-b border-outline">
                        <ScoreAlertsOptIn slug={bootstrap.slug} />
                      </div>
                    )}

                    {/* Guest name bar for anonymous users */}
                    {viewer.isUnlocked && isAnonymousViewer && (
                      <div className="px-4 py-2 border-b border-outline bg-amber-900/20 flex items-center justify-between text-xs" data-testid="guest-name-bar">
                        {isEditingGuestName ? (
                          <form
                            className="flex flex-wrap items-center gap-2 w-full"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const input = e.currentTarget.elements.namedItem('guestName') as HTMLInputElement;
                              if (input.value.trim()) handleChangeGuestName(input.value);
                            }}
                            data-testid="form-guest-name"
                          >
                            <input name="guestName" type="text" defaultValue={guestDisplayName || ''} maxLength={50} autoFocus className="flex-1 bg-black/40 border border-amber-600/50 rounded px-2 py-1 min-h-[44px] text-white text-sm" placeholder="Enter your name" data-testid="input-guest-name" aria-label="Guest display name" />
                            <button type="submit" className="text-amber-400 hover:text-amber-300 font-medium" data-testid="btn-guest-name-save">Save</button>
                            <button type="button" onClick={() => { setIsEditingGuestName(false); setGuestNameError(null); }} className="text-gray-400 hover:text-gray-300" data-testid="btn-guest-name-cancel">Cancel</button>
                            {guestNameError && <p role="alert" className="w-full text-red-300" data-testid="error-guest-name-change">{guestNameError}</p>}
                          </form>
                        ) : (
                          <>
                            <span className="text-amber-200/80">
                              Chatting as <strong className="text-amber-300">{guestDisplayName || 'Guest'}</strong>
                            </span>
                            <button onClick={() => setIsEditingGuestName(true)} className="text-amber-400 hover:text-amber-300 underline" data-testid="btn-guest-change-name" aria-label="Change guest name">Change name</button>
                          </>
                        )}
                      </div>
                    )}

                    {/* Content */}
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                      {showGuestNamePrompt ? (
                        <div className="flex-1 flex items-center justify-center p-6">
                          <GuestNamePrompt 
                            slug={bootstrap.slug} 
                            onSubmit={handleGuestNameSubmit}
                            error={guestNameError}
                            data-testid="guest-name-prompt-desktop"
                          />
                        </div>
                      ) : viewer.isUnlocked ? (
                        <Chat
                          messages={chatMessages}
                          onSend={sendChat}
                          currentUserId={chatV2.currentUserId}
                          mode="embedded"
                          title=""
                          isLoading={chatV2.isLoading}
                          disabled={!chatV2.isConnected}
                          emptyMessage="No messages yet. Be the first to chat!"
                          variant="twitch"
                          className="h-full"
                          data-testid="chat-panel-v2"
                          reporting={reporting}
                          unsentMessage={unsentChat}
                          onUnsentMessageShown={clearUnsentChat}
                        />
                      ) : (
                        <div className="flex-1 flex flex-col">
                          <div className="flex-1 overflow-y-auto p-4 space-y-2" data-testid="list-chat-messages">
                            {chat.error && (
                              <ErrorBanner message={chat.error} />
                            )}
                            {chat.messages.length === 0 ? (
                              <p className="text-center text-muted-foreground py-8 text-sm">No messages yet. Be the first to chat!</p>
                            ) : (
                              chat.messages.map((msg) => (
                                <div key={msg.id} className="p-3 bg-muted/50 rounded-lg" data-testid={`chat-msg-${msg.id}`}>
                                  <div className="text-xs font-semibold text-muted-foreground mb-1">{msg.displayName}</div>
                                  <div className="text-sm leading-relaxed break-words text-white">{msg.message}</div>
                                </div>
                              ))
                            )}
                          </div>

                          <div className="border-t border-outline p-4 bg-background/50">
                            {!showInlineRegistration ? (
                              <div className="space-y-3 text-center">
                                <p className="text-sm text-muted-foreground">Register your email to send messages</p>
                                <TouchButton onClick={() => setShowInlineRegistration(true)} variant="primary" data-testid="btn-open-viewer-auth" className="w-full">Register to Chat</TouchButton>
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <div className="flex items-center justify-between mb-2">
                                  <h3 className="text-sm font-semibold text-white">Join the Chat</h3>
                                  <button onClick={() => setShowInlineRegistration(false)} className="text-muted-foreground hover:text-white transition-colors" data-testid="btn-cancel-inline-registration" aria-label="Cancel registration"><X className="w-4 h-4" /></button>
                                </div>
                                <p className="text-xs text-muted-foreground mb-3">Register your email to start chatting</p>
                                <form
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const formData = new FormData(e.currentTarget);
                                    const displayName = formData.get('displayName') as string;
                                    const email = formData.get('email') as string;
                                    if (!displayName || !email) return;
                                    await handleViewerRegister(email, displayName);
                                    setShowInlineRegistration(false);
                                  }}
                                  className="space-y-3"
                                  data-testid="form-viewer-register"
                                >
                                  <div>
                                    <label htmlFor="inline-displayName" className="sr-only">Display Name</label>
                                    <Input id="inline-displayName" name="displayName" type="text" placeholder="Your name" required className="w-full bg-background/80 border-outline text-white placeholder:text-white/50" data-testid="input-name" defaultValue={globalAuth.viewerFirstName && globalAuth.viewerLastName ? `${globalAuth.viewerFirstName} ${globalAuth.viewerLastName}` : globalAuth.viewerFirstName || ''} />
                                  </div>
                                  <div>
                                    <label htmlFor="inline-email" className="sr-only">Email Address</label>
                                    <Input id="inline-email" name="email" type="email" placeholder="you@example.com" required className="w-full bg-background/80 border-outline text-white placeholder:text-white/50" data-testid="input-email" defaultValue={globalAuth.viewerEmail || ''} />
                                  </div>
                                  <TouchButton type="submit" disabled={viewer.isLoading || globalAuth.isLoading} variant="primary" className="w-full" data-testid="btn-submit-viewer-register">
                                    {viewer.isLoading || globalAuth.isLoading ? 'Registering...' : 'Register'}
                                  </TouchButton>
                                  {viewer.error && (
                                    <div className="flex justify-center">
                                      <InlineError message={viewer.error} />
                                    </div>
                                  )}
                                  <p className="text-xs text-muted-foreground text-center">
                                    We&apos;ll send you a secure link to verify your email. No password required!
                                  </p>
                                </form>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* v2 Viewer Auth Modal */}
        <ClockEditSheet
          isOpen={clockSheetOpen}
          currentTime={scoreboardData.time}
          clockRunning={scoreboardData.clockRunning}
          onToggleRunning={toggleClock}
          onSave={saveClock}
          onClose={() => setClockSheetOpen(false)}
        />
        <HalfEditSheet
          isOpen={halfSheetOpen}
          sportId={scoreboardData.sportId ?? bootstrap?.sport ?? 'soccer'}
          onSave={savePeriod}
          onClose={() => setHalfSheetOpen(false)}
        />
        {reporting && (
          <ReportEventSheet
            isOpen={overlayReport !== null}
            onClose={() => setOverlayReport(null)}
            sportId={reporting.sportId}
            homeTeamName={reporting.homeTeamName}
            awayTeamName={reporting.awayTeamName}
            onReport={reporting.onReport}
            category={overlayReport?.category}
            preselectedTeam={overlayReport?.team}
          />
        )}
        <ViewerAuthModal
          isOpen={showViewerAuthModal}
          onClose={() => setShowViewerAuthModal(false)}
          onRegister={handleJoinSubmit}
          isLoading={viewer.isLoading}
          error={joinSheet.error}
          nameOnly={allowNameOnly}
          title={joinSheet.title}
          description={joinSheet.description}
          submitLabel={joinSheet.submitLabel}
          defaultEmail={globalAuth.viewerEmail || ''}
          defaultName={allowNameOnly ? savedGuestName(pageSlug) || '' : globalAuth.viewerName || ''}
        />

        {/* Debug Panel - shows in dev or with ?debug=true */}
        <ChatDebugPanel
          bootstrap={bootstrap}
          viewer={{
            isUnlocked: viewer.isUnlocked,
            token: viewer.token,
            viewerId: viewer.viewerId,
            isLoading: viewer.isLoading,
            error: viewer.error,
          }}
          chat={{
            isConnected: chat.isConnected,
            messages: chat.messages,
            error: chat.error || null,
          }}
          effectiveGameId={effectiveGameId}
        />
      </div>
    </div>
    </ScoreEditGate.Provider>
  );
}

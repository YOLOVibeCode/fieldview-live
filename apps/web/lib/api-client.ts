/**
 * Typed API Client
 * 
 * Client for making API requests to the backend.
 * Types will be generated from OpenAPI spec.
 * 
 * Enhanced with retry logic and exponential backoff for transient failures.
 */

import type {
  AddCoachTextPhone,
  CoachTextHistory,
  CoachTextPhoneCode,
  CoachTextStatus,
} from '@fieldview/data-model';

function getApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4301';
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ApiRequestOptions extends RequestInit {
  retries?: number;
}

/**
 * Check if an HTTP status code or error is retryable
 */
function isRetryable(statusOrError: number | Error): boolean {
  // Network errors are retryable
  if (statusOrError instanceof Error) return true;
  
  // 502 Bad Gateway and 503 Service Unavailable are retryable
  if (statusOrError === 502 || statusOrError === 503) return true;
  
  // 4xx client errors are NOT retryable
  if (statusOrError >= 400 && statusOrError < 500) return false;
  
  // 500 and 501 are NOT retryable (server bugs, not transient)
  if (statusOrError === 500 || statusOrError === 501) return false;
  
  // Other 5xx errors are retryable
  if (statusOrError >= 500) return true;
  
  return false;
}

/**
 * Calculate exponential backoff delay
 */
function getRetryDelay(attempt: number): number {
  // 100ms * 2^attempt = 100ms, 200ms, 400ms, 800ms, etc.
  return Math.min(100 * Math.pow(2, attempt), 3200);
}

/**
 * Sleep for a given number of milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function apiRequest<T>(
  endpoint: string,
  options?: ApiRequestOptions
): Promise<T> {
  const { retries = 0, ...fetchOptions } = options || {};
  const url = `${getApiUrl()}${endpoint}`;
  
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...fetchOptions,
        headers: {
          'Content-Type': 'application/json',
          ...fetchOptions?.headers,
        },
      });

      if (!response.ok) {
        const error = (await response.json().catch(() => ({}))) as {
          error?: string | { code?: string; message?: string; details?: unknown };
        };
        const errField = error.error;
        const code =
          typeof errField === 'object' && errField !== null && 'code' in errField
            ? String(errField.code)
            : 'UNKNOWN_ERROR';
        const message =
          typeof errField === 'object' && errField !== null && 'message' in errField
            ? String(errField.message)
            : typeof errField === 'string'
              ? errField
              : 'An error occurred';
        const apiError = new ApiError(
          response.status,
          code,
          message,
          typeof errField === 'object' && errField !== null && 'details' in errField
            ? errField.details
            : undefined
        );
        
        // Check if we should retry
        if (attempt < retries && isRetryable(response.status)) {
          lastError = apiError;
          await sleep(getRetryDelay(attempt));
          continue;
        }
        
        throw apiError;
      }

      return (await response.json()) as T;
    } catch (err) {
      // Network error or fetch failure
      if (err instanceof ApiError) {
        throw err; // Already handled above
      }
      
      const networkError = new ApiError(
        0,
        'NETWORK_ERROR',
        err instanceof Error ? err.message : 'Network request failed',
        { originalError: err }
      );
      
      // Check if we should retry
      if (attempt < retries && isRetryable(networkError)) {
        lastError = networkError;
        await sleep(getRetryDelay(attempt));
        continue;
      }
      
      throw networkError;
    }
  }
  
  // Should never reach here, but just in case
  throw lastError || new ApiError(0, 'UNKNOWN_ERROR', 'Request failed after retries');
}

function withBearerToken(token: string | null | undefined): HeadersInit | undefined {
  if (!token) return undefined;
  return { Authorization: `Bearer ${token}` };
}

// Owner streaming providers ("camera sources") — GET /api/owners/me/camera-sources
export interface CameraConnectField {
  name: string;
  label: string;
  type: 'text' | 'email' | 'url' | 'password';
  placeholder?: string;
  help?: string;
}

export interface CameraProviderConnection {
  status: 'active' | 'needs_reconnect';
  /** Non-secret settings only (e.g. login email, club page). Credentials are never returned. */
  config: Record<string, unknown>;
}

export interface CameraProviderInfo {
  id: string;
  displayName: string;
  connectFields: CameraConnectField[];
  connection: CameraProviderConnection | null;
}

// Owner store marketplace onboarding status (GET /api/owners/me/payments/status)
export interface AdminPlatformConfig {
  /** FieldView's fee on each sale, in basis points (500 = 5%). */
  platformFeeBps: number;
  /** The highest fee the payment relay allows, in basis points. */
  maxPlatformFeeBps: number;
  updatedAt: string | null;
}

/** A FieldView announcement as a page shows it (GET /api/public/announcements). */
export interface PlatformAnnouncement {
  id: string;
  message: string;
  createdAt: string;
  /** null = shown until a super admin ends it. */
  expiresAt: string | null;
}

/** The same, with its state, for the super admin's list. */
export interface AdminAnnouncement extends PlatformAnnouncement {
  endedAt: string | null;
  status: 'active' | 'expired' | 'ended';
}

export interface AdminAnnouncementList {
  announcements: AdminAnnouncement[];
  maxLength: number;
  maxHours: number;
}

export interface AdminOwnerFee {
  ownerAccountId: string;
  name?: string;
  contactEmail?: string;
  /** The coach's own rate; null means they pay the platform fee. */
  overrideBps: number | null;
  effectiveBps: number;
}

export type OwnerLevel = 'owner' | 'manager';

export interface OwnerTeamMember {
  id: string;
  email: string;
  role: string;
  level: OwnerLevel;
  /** invited = has not set a password yet. */
  status: 'active' | 'invited';
  createdAt: string;
  lastLoginAt: string | null;
  /** True for the login asking. */
  isYou: boolean;
}

export interface OwnerTeamResponse {
  you: { id: string; email: string; role: string; level: OwnerLevel };
  members: OwnerTeamMember[];
}

export interface OwnerTeamInviteResult {
  member: OwnerTeamMember;
  /** False when the login was created but the email could not be sent. */
  emailSent: boolean;
}

export interface OwnerPaymentsStatus {
  /** FieldView's fee on this coach's sales, in basis points (500 = 5%). */
  platformFeeBps?: number;
  sellerKey: string | null;
  /** The relay's opaque seller ref. */
  merchantId: string | null;
  /** The seller can take charges right now. */
  connected: boolean;
  connectedAt: string | null;
  /** Relay seller status: not_connected | pending | active | restricted | disconnected | action_required. */
  status?: string | null;
  chargesEnabled?: boolean;
  payoutsEnabled?: boolean;
  /** The coach accepted the Recipient Agreement at its current version (step 1). */
  agreementAccepted?: boolean;
  /** The version the coach accepted, if any; older than agreementCurrentVersion means re-acceptance is due. */
  agreementVersion?: string | null;
  /** The version the API asks coaches to accept today. */
  agreementCurrentVersion?: string | null;
  agreementAcceptedAt?: string | null;
  mode?: 'test' | 'live' | null;
}

export interface OwnerPaymentsAgreementResult {
  accepted: boolean;
  version: string;
  acceptedAt: string | null;
  sellerKey: string;
}

// A coach's game page as the owner list shows it (GET /api/owners/direct-streams).
// Viewers watch it at /direct/<slug>.
export interface OwnerGameSummary {
  id: string;
  eventSlug: string;
  title: string;
  scheduledStartAt: string | null;
  status: string;
  scoreboardHomeTeam: string | null;
  scoreboardAwayTeam: string | null;
  scheduledEndAt?: string | null;
  streamUrl?: string | null;
  scoreboardHomeColor?: string | null;
  scoreboardHomeAccentColor?: string | null;
  scoreboardAwayColor?: string | null;
  scoreboardAwayAccentColor?: string | null;
  /** null = follows the team page. */
  paywallEnabled?: boolean | null;
  priceInCents?: number | null;
  paywallMessage?: string | null;
}

/** What the coach form can send for a game; on an edit, only what changed. */
export interface OwnerGameInput {
  opponent?: string;
  startsAt?: string;
  /** null clears the end time. */
  endsAt?: string | null;
  home?: boolean;
  timeZone?: string;
  /** null clears the stream link. */
  streamUrl?: string | null;
  homeColor?: string | null;
  homeAccent?: string | null;
  awayColor?: string | null;
  awayAccent?: string | null;
  /** Owners only. null = follow the team page. */
  paywallEnabled?: boolean | null;
  priceInCents?: number | null;
  paywallMessage?: string | null;
}

export interface OwnerDirectStreamSummary {
  id: string;
  slug: string;
  title: string;
  /** active | archived | deleted */
  status: string;
  streamUrl: string | null;
  scheduledStartAt: string | null;
  paywallEnabled: boolean;
  priceInCents: number;
  chatEnabled: boolean;
  scoreboardEnabled: boolean;
  listed: boolean;
  eventsCount?: number;
  registrationsCount?: number;
  createdAt: string;
}

export interface OwnerPurchaseEarnings {
  purchaseId: string;
  grossCents: number;
  platformFeeCents: number;
  processorFeeCents: number;
  ownerNetCents: number;
}

export interface OwnerEarningsTotals {
  grossCents: number;
  platformFeeCents: number;
  processorFeeCents: number;
  ownerNetCents: number;
}

/** A team page's season pass as the owner portal edits it. Dates are ISO strings. */
export interface OwnerSeasonPassSettings {
  enabled: boolean;
  priceInCents: number | null;
  startsAt: string | null;
  endsAt: string | null;
  label: string | null;
}

export interface OwnerLedgerResponse {
  entries: Array<{
    id: string;
    type: string;
    amountCents: number;
    currency: string;
    referenceType: string;
    referenceId: string;
    description: string;
    createdAt: string;
  }>;
  purchases: OwnerPurchaseEarnings[];
  totals: OwnerEarningsTotals;
}

// Game types
export interface Game {
  id: string;
  ownerAccountId: string;
  keyword: string;
  homeTeam: string;
  awayTeam: string;
  startsAt: string;
  endsAt: string;
  priceCents: number;
  currency: string;
  state: 'draft' | 'active' | 'live' | 'ended' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

// Checkout types
export interface CheckoutRequest {
  viewerEmail: string;
  viewerPhone?: string;
  smsOptIn?: boolean;
  returnUrl?: string;
  couponCode?: string;
}

export interface CheckoutResponse {
  purchaseId: string;
  checkoutUrl: string;
}

// Purchase processing/status types
export interface PurchaseCheckoutSessionResponse {
  checkoutUrl: string;
  status: string;
}

export interface PurchaseStatusResponse {
  purchaseId: string;
  status: 'created' | 'paid' | 'failed' | 'refunded' | 'partially_refunded';
  entitlementToken?: string;
  watchUrl?: string;
}

export interface Purchase {
  id: string;
  amountCents: number;
  currency: string;
  status: 'created' | 'paid' | 'failed' | 'refunded' | 'partially_refunded';
  viewerEmail?: string;
}

export interface SavedPaymentMethod {
  id: string;
  cardBrand: string;
  last4: string;
  expMonth?: number;
  expYear?: number;
}

export interface SavedPaymentMethodsResponse {
  paymentMethods: SavedPaymentMethod[];
}

// Admin types (SupportAdmin / SuperAdmin)
export interface AdminLoginRequest {
  email: string;
  password: string;
  mfaToken?: string;
}

export interface AdminAccount {
  id: string;
  email: string;
  role: 'support_admin' | 'super_admin';
}

export interface AdminLoginResponse {
  adminAccount: AdminAccount;
  sessionToken: string;
  mfaRequired: boolean;
}

export interface AdminMfaSetupResponse {
  secret: string;
  qrCodeUrl: string;
}

export interface AdminMfaVerifyRequest {
  token: string;
}

export interface AdminMfaVerifyResponse {
  success: boolean;
}

export interface AdminSearchResults {
  viewers?: Array<{
    id: string;
    email: string;
    phoneE164?: string;
    purchaseCount?: number;
  }>;
  games?: Array<{
    id: string;
    title: string;
    keywordCode: string;
    ownerAccountName?: string;
  }>;
  purchases?: Array<{
    id: string;
    gameId: string;
    gameTitle: string;
    viewerId: string;
    viewerEmail: string;
    amountCents: number;
    status: string;
    createdAt: string;
  }>;
}

export interface AdminPurchaseTimelineResponse {
  purchaseId: string;
  purchase: {
    id: string;
    gameId: string;
    gameTitle: string;
    viewerId: string;
    viewerEmail: string;
    viewerEmailMasked?: string;
    amountCents: number;
    status: string;
    createdAt: string;
    paidAt?: string;
  };
  events: Array<{
    type: string;
    timestamp: string;
    description: string;
    metadata?: Record<string, unknown>;
  }>;
}

export interface AdminGameAudienceResponse {
  gameId: string;
  purchasers: Array<{
    purchaseId: string;
    emailMasked: string;
    purchasedAt: string;
    amountCents: number;
    watched: boolean;
  }>;
  watchers: Array<{
    purchaseId: string;
    emailMasked: string;
    sessionCount: number;
    lastWatchedAt?: string;
    totalWatchMs?: number;
  }>;
  purchaseToWatchConversionRate: number;
}

export interface AdminPurchaseListItem {
  id: string;
  createdAt: string;
  paidAt?: string;
  status: string;
  gross: number;
  processorFee: number;
  platformFee: number;
  net: number;
  recipientType: string;
  recipientIdentity: string;
  viewer: { email: string; phoneE164?: string };
  game: { id: string; title: string } | null;
  channel?: { id: string; teamSlug: string; displayName: string; orgShortName: string } | null;
  event?: { id: string; canonicalPath?: string } | null;
  /** Paid games: the DirectStream the parent bought access to. */
  directStream?: { id: string; slug: string; title: string } | null;
  /** The game a one-game ticket was bought for. */
  directStreamEvent?: { id: string; eventSlug: string; title: string } | null;
  /** A season pass for the team page. */
  seasonPass?: boolean;
}

export interface AdminPurchasesListResponse {
  purchases: AdminPurchaseListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface RevenueByMonth {
  month: string;
  platformFeeCents: number;
  processorFeeCents: number;
  grossCents: number;
  purchaseCount: number;
}

export interface TopOwner {
  ownerAccountId: string;
  name: string;
  contactEmail: string;
  platformFeeCents: number;
  grossCents: number;
  purchaseCount: number;
}

export interface PlatformRevenueResponse {
  totalPlatformRevenueCents: number;
  totalProcessorFeeCents: number;
  totalGrossRevenueCents: number;
  totalPurchases: number;
  thisMonthRevenueCents: number;
  thisWeekRevenueCents: number;
  revenueByMonth: RevenueByMonth[];
  topOwners: TopOwner[];
}

// Coupon types
export interface CouponValidationRequest {
  code: string;
  gameId?: string;
  viewerEmail: string;
}

export interface CouponValidationResponse {
  valid: boolean;
  discountCents?: number;
  discountType?: 'percentage' | 'fixed_cents';
  discountValue?: number;
  error?: string;
}

export interface CouponCode {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed_cents';
  discountValue: number;
  ownerAccountId?: string | null;
  gameId?: string | null;
  maxUses?: number | null;
  usedCount: number;
  maxUsesPerViewer: number;
  minPurchaseCents?: number | null;
  validFrom: string;
  validTo?: string | null;
  status: 'active' | 'disabled';
  createdAt: string;
}

export interface CouponListResponse {
  coupons: CouponCode[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateCouponRequest {
  code: string;
  discountType: 'percentage' | 'fixed_cents';
  discountValue: number;
  ownerAccountId?: string | null;
  gameId?: string | null;
  maxUses?: number | null;
  maxUsesPerViewer?: number;
  minPurchaseCents?: number | null;
  validFrom?: string;
  validTo?: string | null;
}

export interface UpdateCouponRequest {
  status?: 'active' | 'disabled';
  maxUses?: number | null;
  validTo?: string | null;
}

// Watch types
export interface WatchBootstrapResponse {
  streamUrl: string;
  playerType: 'hls' | 'embed';
  state: 'not_started' | 'live' | 'ended' | 'unavailable';
  validTo: string;
  gameInfo: {
    title?: string;
    startsAt?: string;
  };
  protectionLevel?: 'strong' | 'moderate' | 'best_effort';
}

export interface WatchCreateSessionRequest {
  metadata?: Record<string, unknown>;
}

export interface WatchCreateSessionResponse {
  sessionId: string;
  startedAt: string;
}

export type TelemetryEventType = 'buffer' | 'error' | 'play' | 'pause' | 'seek' | 'quality_change';

export interface TelemetryEvent {
  type: TelemetryEventType;
  timestamp: number;
  duration?: number;
  errorCode?: string;
  errorMessage?: string;
  metadata?: Record<string, unknown>;
}

export interface WatchSubmitTelemetryRequest {
  events: TelemetryEvent[];
}

export interface WatchEndSessionRequest {
  totalWatchMs: number;
  totalBufferMs: number;
  bufferEvents: number;
  fatalErrors: number;
  startupLatencyMs?: number;
  streamDownMs?: number;
}

export interface WatchEndSessionResponse {
  sessionId: string;
  endedAt?: string;
  totalWatchMs?: number;
  totalBufferMs?: number;
  bufferEvents?: number;
  fatalErrors?: number;
}

// API client methods
export const apiClient = {
  /**
   * Get game by ID
   */
  async getGame(gameId: string): Promise<Game> {
    return apiRequest<Game>(`/api/public/games/${gameId}`);
  },

  /**
   * Create checkout
   */
  async createCheckout(
    gameId: string,
    data: CheckoutRequest
  ): Promise<CheckoutResponse> {
    return apiRequest<CheckoutResponse>(`/api/public/games/${gameId}/checkout`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Create checkout for watch link channel
   */
  async createChannelCheckout(
    orgShortName: string,
    teamSlug: string,
    data: CheckoutRequest
  ): Promise<CheckoutResponse> {
    return apiRequest<CheckoutResponse>(`/api/public/watch-links/${encodeURIComponent(orgShortName)}/${encodeURIComponent(teamSlug)}/checkout`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Subscribe to notifications
   */
  async subscribe(data: {
    email: string;
    phoneE164?: string;
    smsOptIn?: boolean;
    organizationId?: string;
    channelId?: string;
    eventId?: string;
    preference?: 'email' | 'sms' | 'both';
  }): Promise<{ success: boolean; message: string }> {
    return apiRequest(`/api/public/subscriptions`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async createPurchaseCheckoutSession(
    purchaseId: string,
    data?: { returnUrl?: string },
  ): Promise<PurchaseCheckoutSessionResponse> {
    return apiRequest<PurchaseCheckoutSessionResponse>(`/api/public/purchases/${purchaseId}/checkout-session`, {
      method: 'POST',
      body: JSON.stringify(data ?? {}),
    });
  },

  /**
   * Get purchase details
   */
  async getPurchase(purchaseId: string): Promise<Purchase> {
    return apiRequest<Purchase>(`/api/public/purchases/${purchaseId}`);
  },

  /**
   * Poll purchase status (used by success page)
   */
  async getPurchaseStatus(purchaseId: string): Promise<PurchaseStatusResponse> {
    return apiRequest<PurchaseStatusResponse>(`/api/public/purchases/${purchaseId}/status`);
  },

  /**
   * Admin login (returns sessionToken)
   */
  async adminLogin(data: AdminLoginRequest): Promise<AdminLoginResponse> {
    return apiRequest<AdminLoginResponse>(`/api/admin/login`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Admin MFA setup (requires admin session token)
   */
  async adminMfaSetup(sessionToken: string): Promise<AdminMfaSetupResponse> {
    return apiRequest<AdminMfaSetupResponse>(`/api/admin/mfa/setup`, {
      method: 'POST',
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * Admin MFA verify (requires admin session token)
   */
  async adminMfaVerify(sessionToken: string, data: AdminMfaVerifyRequest): Promise<AdminMfaVerifyResponse> {
    return apiRequest<AdminMfaVerifyResponse>(`/api/admin/mfa/verify`, {
      method: 'POST',
      headers: {
        ...withBearerToken(sessionToken),
      },
      body: JSON.stringify(data),
    });
  },

  /**
   * Admin search (requires admin session token)
   */
  async adminSearch(sessionToken: string, q: string): Promise<AdminSearchResults> {
    return apiRequest<AdminSearchResults>(`/api/admin/search?q=${encodeURIComponent(q)}`, {
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * Admin purchase timeline (requires admin session token)
   */
  async adminGetPurchaseTimeline(sessionToken: string, purchaseId: string): Promise<AdminPurchaseTimelineResponse> {
    return apiRequest<AdminPurchaseTimelineResponse>(`/api/admin/purchases/${purchaseId}`, {
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * Admin game audience (requires admin session token)
   */
  async adminGetGameAudience(
    sessionToken: string,
    ownerId: string,
    gameId: string
  ): Promise<AdminGameAudienceResponse> {
    return apiRequest<AdminGameAudienceResponse>(`/api/admin/owners/${ownerId}/games/${gameId}/audience`, {
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * Admin platform revenue stats (requires admin session token)
   */
  async adminGetPlatformConfig(sessionToken: string): Promise<AdminPlatformConfig> {
    return apiRequest<AdminPlatformConfig>(`/api/admin/config`, {
      headers: { ...withBearerToken(sessionToken) },
    });
  },

  async adminUpdatePlatformFee(sessionToken: string, platformFeeBps: number): Promise<AdminPlatformConfig> {
    return apiRequest<AdminPlatformConfig>(`/api/admin/config`, {
      method: 'PATCH',
      headers: { ...withBearerToken(sessionToken) },
      body: JSON.stringify({ platformFeeBps }),
    });
  },

  async adminFindOwnerFee(sessionToken: string, email: string): Promise<AdminOwnerFee> {
    return apiRequest<AdminOwnerFee>(`/api/admin/config/owner-fee?email=${encodeURIComponent(email)}`, {
      headers: { ...withBearerToken(sessionToken) },
    });
  },

  /** null clears the coach's override so they pay the platform fee. */
  async adminSetOwnerFee(sessionToken: string, ownerAccountId: string, platformFeeBps: number | null): Promise<AdminOwnerFee> {
    return apiRequest<AdminOwnerFee>(`/api/admin/config/owners/${encodeURIComponent(ownerAccountId)}/fee`, {
      method: 'PUT',
      headers: { ...withBearerToken(sessionToken) },
      body: JSON.stringify({ platformFeeBps }),
    });
  },

  /** The announcements every team and game page should show right now. No sign-in. */
  async getAnnouncements(): Promise<{ announcements: PlatformAnnouncement[] }> {
    return apiRequest<{ announcements: PlatformAnnouncement[] }>(`/api/public/announcements`);
  },

  async adminListAnnouncements(sessionToken: string): Promise<AdminAnnouncementList> {
    return apiRequest<AdminAnnouncementList>(`/api/admin/announcements`, {
      headers: { ...withBearerToken(sessionToken) },
    });
  },

  /** hours: how long to show it; null = until it is ended. Super admin only. */
  async adminCreateAnnouncement(
    sessionToken: string,
    input: { message: string; hours: number | null },
  ): Promise<AdminAnnouncement> {
    return apiRequest<AdminAnnouncement>(`/api/admin/announcements`, {
      method: 'POST',
      headers: { ...withBearerToken(sessionToken) },
      body: JSON.stringify(input),
    });
  },

  async adminEndAnnouncement(sessionToken: string, id: string): Promise<AdminAnnouncement> {
    return apiRequest<AdminAnnouncement>(`/api/admin/announcements/${encodeURIComponent(id)}/end`, {
      method: 'POST',
      headers: { ...withBearerToken(sessionToken) },
    });
  },

  async adminGetPlatformRevenue(sessionToken: string): Promise<PlatformRevenueResponse> {
    return apiRequest<PlatformRevenueResponse>(`/api/admin/platform/revenue`, {
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * Validate a coupon code for a game purchase
   */
  async validateCoupon(data: CouponValidationRequest): Promise<CouponValidationResponse> {
    return apiRequest<CouponValidationResponse>(`/api/public/coupons/validate`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Admin list coupons (requires admin session token)
   */
  async adminListCoupons(
    sessionToken: string,
    options?: { status?: string; limit?: number; offset?: number }
  ): Promise<CouponListResponse> {
    const params = new URLSearchParams();
    if (options?.status) params.set('status', options.status);
    if (options?.limit) params.set('limit', String(options.limit));
    if (options?.offset) params.set('offset', String(options.offset));
    const query = params.toString();
    return apiRequest<CouponListResponse>(`/api/admin/coupons${query ? `?${query}` : ''}`, {
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * Admin create coupon (requires admin session token)
   */
  async adminCreateCoupon(sessionToken: string, data: CreateCouponRequest): Promise<CouponCode> {
    return apiRequest<CouponCode>(`/api/admin/coupons`, {
      method: 'POST',
      headers: {
        ...withBearerToken(sessionToken),
      },
      body: JSON.stringify(data),
    });
  },

  /**
   * Admin get coupon details (requires admin session token)
   */
  async adminGetCoupon(sessionToken: string, couponId: string): Promise<CouponCode> {
    return apiRequest<CouponCode>(`/api/admin/coupons/${couponId}`, {
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * Admin update coupon (requires admin session token)
   */
  async adminUpdateCoupon(sessionToken: string, couponId: string, data: UpdateCouponRequest): Promise<CouponCode> {
    return apiRequest<CouponCode>(`/api/admin/coupons/${couponId}`, {
      method: 'PATCH',
      headers: {
        ...withBearerToken(sessionToken),
      },
      body: JSON.stringify(data),
    });
  },

  /**
   * Admin delete (disable) coupon (requires admin session token)
   */
  async adminDeleteCoupon(sessionToken: string, couponId: string): Promise<void> {
    await apiRequest<void>(`/api/admin/coupons/${couponId}`, {
      method: 'DELETE',
      headers: {
        ...withBearerToken(sessionToken),
      },
    });
  },

  /**
   * List purchases with filters and payout breakdown
   */
  async adminListPurchases(
    sessionToken: string,
    options?: {
      startDate?: string;
      endDate?: string;
      status?: string;
      orgShortName?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<AdminPurchasesListResponse> {
    const params = new URLSearchParams();
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    if (options?.status) params.set('status', options.status);
    if (options?.orgShortName) params.set('orgShortName', options.orgShortName);
    if (options?.limit) params.set('limit', String(options.limit));
    if (options?.offset) params.set('offset', String(options.offset));
    const qs = params.toString();
    return apiRequest<AdminPurchasesListResponse>(`/api/admin/purchases${qs ? `?${qs}` : ''}`, {
      headers: { ...withBearerToken(sessionToken) },
    });
  },

  /**
   * Get watch bootstrap by entitlement token
   */
  async getWatchBootstrap(token: string): Promise<WatchBootstrapResponse> {
    return apiRequest<WatchBootstrapResponse>(`/api/public/watch/${encodeURIComponent(token)}`);
  },

  /**
   * Create a playback session for entitlement token
   */
  async createWatchSession(
    token: string,
    data: WatchCreateSessionRequest = {}
  ): Promise<WatchCreateSessionResponse> {
    return apiRequest<WatchCreateSessionResponse>(`/api/public/watch/${encodeURIComponent(token)}/sessions`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Submit telemetry events for a playback session
   */
  async submitWatchTelemetry(
    token: string,
    sessionId: string,
    data: WatchSubmitTelemetryRequest
  ): Promise<void> {
    await apiRequest<unknown>(
      `/api/public/watch/${encodeURIComponent(token)}/telemetry?sessionId=${encodeURIComponent(sessionId)}`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  /**
   * End a playback session with telemetry summary
   */
  async endWatchSession(
    token: string,
    sessionId: string,
    data: WatchEndSessionRequest
  ): Promise<WatchEndSessionResponse> {
    return apiRequest<WatchEndSessionResponse>(
      `/api/public/watch/${encodeURIComponent(token)}/sessions/${encodeURIComponent(sessionId)}/end`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  /**
   * Owner relay-payments (Connect Hub) onboarding — all require the owner token.
   */
  async ownerPaymentsStatus(ownerToken: string): Promise<OwnerPaymentsStatus> {
    return apiRequest<OwnerPaymentsStatus>(`/api/owners/me/payments/status`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  /** Who is on the account, and who is asking. Any signed-in login can read it. */
  async ownerTeam(ownerToken: string): Promise<OwnerTeamResponse> {
    return apiRequest<OwnerTeamResponse>(`/api/owners/me/team`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  async ownerTeamInvite(
    ownerToken: string,
    body: { email: string; level: OwnerLevel }
  ): Promise<OwnerTeamInviteResult> {
    return apiRequest<OwnerTeamInviteResult>(`/api/owners/me/team/invite`, {
      method: 'POST',
      headers: { ...withBearerToken(ownerToken) },
      body: JSON.stringify(body),
    });
  },

  async ownerTeamResend(ownerToken: string, userId: string): Promise<{ emailSent: boolean }> {
    return apiRequest<{ emailSent: boolean }>(`/api/owners/me/team/${encodeURIComponent(userId)}/resend`, {
      method: 'POST',
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  async ownerTeamChangeLevel(
    ownerToken: string,
    userId: string,
    level: OwnerLevel
  ): Promise<{ member: OwnerTeamMember }> {
    return apiRequest<{ member: OwnerTeamMember }>(`/api/owners/me/team/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: { ...withBearerToken(ownerToken) },
      body: JSON.stringify({ level }),
    });
  },

  async ownerTeamRemove(ownerToken: string, userId: string): Promise<{ removed: boolean }> {
    return apiRequest<{ removed: boolean }>(`/api/owners/me/team/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  async ownerLedger(ownerToken: string): Promise<OwnerLedgerResponse> {
    return apiRequest<OwnerLedgerResponse>(`/api/owners/me/ledger`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  /** A team page's season pass settings (Owners and Managers can read them). */
  async ownerSeasonPass(ownerToken: string, teamPageId: string): Promise<OwnerSeasonPassSettings> {
    return apiRequest<OwnerSeasonPassSettings>(`/api/owners/direct-streams/${teamPageId}/season-pass`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  /** Saves a team page's season pass (Owners only). */
  async saveOwnerSeasonPass(
    ownerToken: string,
    teamPageId: string,
    settings: OwnerSeasonPassSettings,
  ): Promise<OwnerSeasonPassSettings & { extendedPasses: number }> {
    return apiRequest<OwnerSeasonPassSettings & { extendedPasses: number }>(
      `/api/owners/direct-streams/${teamPageId}/season-pass`,
      { method: 'PUT', headers: { ...withBearerToken(ownerToken) }, body: JSON.stringify(settings) },
    );
  },

  /** Games under one team page. */
  async ownerTeamGames(
    ownerToken: string,
    teamPageId: string
  ): Promise<{ games: OwnerGameSummary[] }> {
    return apiRequest<{ games: OwnerGameSummary[] }>(
      `/api/owners/direct-streams/${encodeURIComponent(teamPageId)}/games`,
      { headers: { ...withBearerToken(ownerToken) } }
    );
  },

  async createOwnerTeamGame(
    ownerToken: string,
    teamPageId: string,
    body: OwnerGameInput & { opponent: string; startsAt: string; home: boolean }
  ): Promise<{ game: OwnerGameSummary }> {
    return apiRequest<{ game: OwnerGameSummary }>(
      `/api/owners/direct-streams/${encodeURIComponent(teamPageId)}/games`,
      {
        method: 'POST',
        headers: { ...withBearerToken(ownerToken) },
        body: JSON.stringify(body),
      }
    );
  },

  async updateOwnerTeamGame(
    ownerToken: string,
    teamPageId: string,
    gameId: string,
    body: OwnerGameInput
  ): Promise<{ game: OwnerGameSummary }> {
    return apiRequest<{ game: OwnerGameSummary }>(
      `/api/owners/direct-streams/${encodeURIComponent(teamPageId)}/games/${encodeURIComponent(gameId)}`,
      {
        method: 'PATCH',
        headers: { ...withBearerToken(ownerToken) },
        body: JSON.stringify(body),
      }
    );
  },

  /** Takes a game off the schedule (it is archived, not deleted). */
  async cancelOwnerTeamGame(
    ownerToken: string,
    teamPageId: string,
    gameId: string
  ): Promise<{ game: OwnerGameSummary }> {
    return apiRequest<{ game: OwnerGameSummary }>(
      `/api/owners/direct-streams/${encodeURIComponent(teamPageId)}/games/${encodeURIComponent(gameId)}/archive`,
      { method: 'POST', headers: { ...withBearerToken(ownerToken) } }
    );
  },

  /** The coach's game pages, newest first. */
  async ownerDirectStreams(
    ownerToken: string,
    status: 'active' | 'archived' | 'all' = 'active'
  ): Promise<{ streams: OwnerDirectStreamSummary[] }> {
    return apiRequest<{ streams: OwnerDirectStreamSummary[] }>(`/api/owners/direct-streams?status=${status}`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  /**
   * Owner streaming providers (camera sources) — all require the owner token.
   */
  async ownerCameraSources(ownerToken: string): Promise<{ providers: CameraProviderInfo[] }> {
    return apiRequest<{ providers: CameraProviderInfo[] }>(`/api/owners/me/camera-sources`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  async ownerCameraSourceConnect(
    ownerToken: string,
    providerId: string,
    fields: Record<string, string>
  ): Promise<{ id: string; displayName: string; connection: CameraProviderConnection }> {
    return apiRequest(`/api/owners/me/camera-sources/${encodeURIComponent(providerId)}`, {
      method: 'PUT',
      headers: { ...withBearerToken(ownerToken) },
      body: JSON.stringify({ fields }),
    });
  },

  async ownerCameraSourceDisconnect(ownerToken: string, providerId: string): Promise<{ disconnected: boolean }> {
    return apiRequest<{ disconnected: boolean }>(`/api/owners/me/camera-sources/${encodeURIComponent(providerId)}`, {
      method: 'DELETE',
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  /**
   * Owner text commands: the phones on a login (its own and its helpers') that run game day
   * by text. All of these require the owner token.
   */
  async ownerTextCommands(ownerToken: string): Promise<CoachTextStatus> {
    return apiRequest<CoachTextStatus>(`/api/owners/me/text-commands`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  /**
   * Adds a phone for the person named. The answer carries its code, which is shown once and
   * kept nowhere. A number still waiting on this login gets a fresh code on the same row.
   */
  async ownerTextCommandsAddPhone(
    ownerToken: string,
    input: AddCoachTextPhone
  ): Promise<CoachTextPhoneCode> {
    return apiRequest<CoachTextPhoneCode>(`/api/owners/me/text-commands/phones`, {
      method: 'POST',
      headers: { ...withBearerToken(ownerToken) },
      body: JSON.stringify(input),
      cache: 'no-store',
    });
  },

  /** A new code for a phone that is waiting or expired. Shown once, like the first. */
  async ownerTextCommandsNewCode(ownerToken: string, phoneId: string): Promise<CoachTextPhoneCode> {
    return apiRequest<CoachTextPhoneCode>(
      `/api/owners/me/text-commands/phones/${encodeURIComponent(phoneId)}/code`,
      {
        method: 'POST',
        headers: { ...withBearerToken(ownerToken) },
        cache: 'no-store',
      }
    );
  },

  async ownerTextCommandsRemovePhone(
    ownerToken: string,
    phoneId: string
  ): Promise<{ removed: boolean }> {
    return apiRequest<{ removed: boolean }>(
      `/api/owners/me/text-commands/phones/${encodeURIComponent(phoneId)}`,
      {
        method: 'DELETE',
        headers: { ...withBearerToken(ownerToken) },
      }
    );
  },

  async ownerTextCommandsSetTimeZone(
    ownerToken: string,
    timeZone: string
  ): Promise<CoachTextStatus> {
    return apiRequest<CoachTextStatus>(`/api/owners/me/text-commands`, {
      method: 'PATCH',
      headers: { ...withBearerToken(ownerToken) },
      body: JSON.stringify({ timeZone }),
    });
  },

  async ownerTextCommandsHistory(ownerToken: string, limit?: number): Promise<CoachTextHistory> {
    const query = limit === undefined ? '' : `?limit=${encodeURIComponent(String(limit))}`;
    return apiRequest<CoachTextHistory>(`/api/owners/me/text-commands/history${query}`, {
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  async ownerPaymentsConnect(ownerToken: string): Promise<{ onboardingUrl: string; sellerKey: string }> {
    return apiRequest<{ onboardingUrl: string; sellerKey: string }>(`/api/owners/me/payments/connect`, {
      method: 'POST',
      headers: { ...withBearerToken(ownerToken) },
    });
  },

  /** Step 1 of payout setup: record the coach's acceptance of the Recipient Agreement. */
  async ownerPaymentsAcceptAgreement(ownerToken: string, version?: string): Promise<OwnerPaymentsAgreementResult> {
    return apiRequest<OwnerPaymentsAgreementResult>(`/api/owners/me/payments/agreement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...withBearerToken(ownerToken) },
      body: JSON.stringify(version ? { version } : {}),
    });
  },
};

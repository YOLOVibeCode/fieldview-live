/**
 * FieldView's adapter over @noctusoft/store-client — the relay's own client —
 * for marketplace payments: coach onboarding, viewer buy links, refunds.
 *
 * Every relay call goes through client.marketplace(product).seller(key), so the
 * only paths FieldView ever uses are the Connect Hub routes the relay documents
 * (noctusoft-relay docs/api/store/README.md, "Marketplace"; see
 * packages/store-client/VENDORED.md). Buy links are signed locally with the
 * product's Connect key and never touch the relay until the viewer clicks.
 */

import crypto from 'crypto';

import { createStoreClient, StoreError } from '@noctusoft/store-client';
import type { SellerClient, StoreClient } from '@noctusoft/store-client';

import { AppError } from '../lib/errors';
import type { MarketplaceConfig } from '../lib/marketplace';

/** What the relay knows about a coach's seller (GET …/recipients/:seller). */
export interface MarketplaceSellerStatus {
  /** false when the relay has no recipient row yet: the coach has not accepted the agreement. */
  exists: boolean;
  /** The seller can take charges right now (chargesEnabled, not pending or disconnected). */
  connected: boolean;
  /** Relay seller status: not_connected | pending | active | restricted | disconnected | action_required. */
  status: string | null;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  /** Opaque seller ref on the relay (shown as the merchant id). */
  sellerRef: string | null;
  mode: 'test' | 'live' | null;
  agreementAccepted: boolean;
  agreementVersion: string | null;
  agreementAcceptedAt: string | null;
}

export interface MarketplaceOnboardingDetails {
  /** Prefills the provider's form. */
  email?: string;
  /** What the seller sells, at most 200 characters. */
  productDescription?: string;
}

export interface IMarketplaceStoreOnboarding {
  acceptAgreement(sellerKey: string, version: string): Promise<{ version: string; acceptedAt: string | null }>;
  buildOnboardingUrl(sellerKey: string, returnUrl: string, details?: MarketplaceOnboardingDetails): Promise<string>;
  getSellerStatus(sellerKey: string): Promise<MarketplaceSellerStatus>;
}

export interface MarketplaceCheckoutInput {
  sellerKey: string;
  amountCents: number;
  currency: string;
  purchaseId: string;
  successUrl: string;
  cancelUrl: string;
  /** Required by the relay at the viewer's click; refused here so it fails before the redirect. */
  buyerEmail?: string;
  /** What the viewer sees they pay for on the hosted page (up to 120 characters). */
  description?: string;
  /**
   * FieldView's fee on this sale in basis points (the super-admin setting or the
   * coach's override). Sent to the relay, which charges it as the Stripe
   * application fee, up to the product's ceiling.
   */
  feeBps: number;
}

export interface MarketplaceCheckoutResult {
  checkoutUrl: string;
  /** The relay's checkoutRef for the hosted checkout. */
  checkoutId: string | null;
  /** Unknown until the paid event arrives (refs.paymentId). */
  paymentId: string | null;
}

export interface MarketplaceRefundInput {
  sellerKey: string;
  /** The opaque paymentRef the paid event delivered (Purchase.paymentProviderPaymentId). */
  paymentId: string;
  amountCents: number;
  refundId: string;
  reason?: string;
}

export interface IMarketplaceStorePayments {
  createCheckout(input: MarketplaceCheckoutInput): Promise<MarketplaceCheckoutResult>;
  refund(input: MarketplaceRefundInput): Promise<void>;
}

type FetchFn = typeof globalThis.fetch;

/**
 * One idempotency key per purchase and terms. The relay keys the Stripe session on
 * it, so a parent who clicks Pay again reopens the same session instead of a second
 * one. Any change to what is charged (amount, fee, buyer, return page) is a new key,
 * because Stripe refuses a reused key with different parameters.
 */
function checkoutIdempotencyKey(input: MarketplaceCheckoutInput): string {
  const digest = crypto
    .createHash('sha256')
    .update(
      [input.amountCents, input.currency, input.buyerEmail ?? '', input.successUrl, input.description ?? '', input.feeBps].join('|'),
    )
    .digest('hex')
    .slice(0, 12);
  return `checkout-${input.purchaseId}-${digest}`;
}

const NOT_SELLING = new Set(['pending', 'disconnected']);

const NOT_STARTED: MarketplaceSellerStatus = Object.freeze({
  exists: false,
  connected: false,
  status: null,
  chargesEnabled: false,
  payoutsEnabled: false,
  sellerRef: null,
  mode: null,
  agreementAccepted: false,
  agreementVersion: null,
  agreementAcceptedAt: null,
});

function toIsoString(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // The relay stores agreement acceptance as unix seconds.
    return new Date(value * 1000).toISOString();
  }
  if (typeof value === 'string' && value) {
    return value;
  }
  return null;
}

export class MarketplaceStoreService implements IMarketplaceStoreOnboarding, IMarketplaceStorePayments {
  private client: StoreClient | null = null;

  constructor(
    private readonly config: MarketplaceConfig,
    private readonly fetchFn: FetchFn = globalThis.fetch,
  ) {}

  private relay(): StoreClient {
    if (!this.client) {
      if (!this.config.apiKey) {
        throw new AppError('STORE_NOT_CONFIGURED', 'NOCTUSOFT_API_KEY is not set; the store cannot be reached.', 503);
      }
      this.client = createStoreClient({
        baseUrl: this.config.storeBaseUrl,
        apiKey: this.config.apiKey,
        fetch: this.fetchFn,
      });
    }
    return this.client;
  }

  private seller(sellerKey: string): SellerClient {
    return this.relay().marketplace(this.config.productKey).seller(sellerKey);
  }

  private toAppError(err: unknown, fallback: string): AppError {
    if (err instanceof AppError) {
      return err;
    }
    if (err instanceof StoreError) {
      return new AppError(err.code || 'STORE_ERROR', err.message || fallback, err.status >= 500 ? 502 : err.status, err.body);
    }
    const message = err instanceof Error ? err.message : String(err);
    return new AppError('STORE_UNAVAILABLE', `${fallback}: ${message}`, 502);
  }

  private async call<T>(fn: () => Promise<T>, fallback: string): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      throw this.toAppError(err, fallback);
    }
  }

  async acceptAgreement(sellerKey: string, version: string): Promise<{ version: string; acceptedAt: string | null }> {
    const out = (await this.call(() => this.seller(sellerKey).agree({ version }), 'Recording the agreement failed')) as {
      agreement_version_accepted?: unknown;
      agreement_accepted_at?: unknown;
    } | null;
    return {
      version: typeof out?.agreement_version_accepted === 'string' ? out.agreement_version_accepted : version,
      acceptedAt: toIsoString(out?.agreement_accepted_at),
    };
  }

  async buildOnboardingUrl(sellerKey: string, returnUrl: string, details: MarketplaceOnboardingDetails = {}): Promise<string> {
    const body = {
      returnUrl,
      ...(details.email ? { email: details.email } : {}),
      ...(details.productDescription ? { productDescription: details.productDescription } : {}),
    };
    const out = await this.call(() => this.seller(sellerKey).onboard(body), 'Starting payout onboarding failed');
    if (!out?.url) {
      throw new AppError('STORE_ERROR', 'The store returned no onboarding link.', 502);
    }
    return out.url;
  }

  async getSellerStatus(sellerKey: string): Promise<MarketplaceSellerStatus> {
    let view: Record<string, unknown>;
    try {
      view = await this.seller(sellerKey).status();
    } catch (err) {
      if (err instanceof StoreError && err.status === 404) {
        return NOT_STARTED;
      }
      throw this.toAppError(err, 'Reading the seller status failed');
    }
    const status = typeof view.status === 'string' ? view.status : null;
    const chargesEnabled = view.chargesEnabled === true;
    return {
      exists: true,
      connected: chargesEnabled && !NOT_SELLING.has(status ?? ''),
      status,
      chargesEnabled,
      payoutsEnabled: view.payoutsEnabled === true,
      sellerRef: typeof view.sellerRef === 'string' ? view.sellerRef : null,
      mode: view.mode === 'test' || view.mode === 'live' ? view.mode : null,
      agreementAccepted: Boolean(view.agreementAcceptedAt),
      agreementVersion: typeof view.agreementVersion === 'string' ? view.agreementVersion : null,
      agreementAcceptedAt: toIsoString(view.agreementAcceptedAt),
    };
  }

  async createCheckout(input: MarketplaceCheckoutInput): Promise<MarketplaceCheckoutResult> {
    if (!input.buyerEmail) {
      throw new AppError('BUYER_EMAIL_REQUIRED', "Checkout needs the viewer's email address.", 400);
    }
    // The relay takes `feeBps` on an authenticated charge (not on a public buy link);
    // the vendored client's types predate it, and its JS passes the body through.
    const args = {
      userId: input.purchaseId,
      email: input.buyerEmail,
      amountCents: input.amountCents,
      currency: input.currency,
      returnUrl: input.successUrl,
      // Where Stripe sends a parent who backs out. Without it Stripe uses the
      // success page, which then waits on a payment that never happened. The
      // relay passes it through once its seller charge route forwards cancelUrl.
      // Fixed per purchase, so it stays out of the idempotency key.
      cancelUrl: input.cancelUrl,
      description: input.description,
      feeBps: input.feeBps,
      idempotencyKey: checkoutIdempotencyKey(input),
    };
    const out = (await this.call(
      () => this.seller(input.sellerKey).charge(args as Parameters<SellerClient['charge']>[0]),
      'Starting checkout failed',
    )) as { url?: unknown; checkoutRef?: unknown } | null;
    if (typeof out?.url !== 'string' || !out.url) {
      throw new AppError('STORE_ERROR', 'The store returned no checkout page.', 502);
    }
    return {
      checkoutUrl: out.url,
      checkoutId: typeof out.checkoutRef === 'string' ? out.checkoutRef : null,
      paymentId: null,
    };
  }

  async refund(input: MarketplaceRefundInput): Promise<void> {
    await this.call(
      () =>
        this.seller(input.sellerKey).refund(input.paymentId, {
          amountCents: input.amountCents,
          idempotencyKey: `refund-${input.refundId}`,
          ...(input.reason ? { reason: input.reason } : {}),
        }),
      'Refunding on the store failed',
    );
  }
}

/**
 * Store marketplace inbound webhook (event v1).
 */

import express, { type Router } from 'express';

import { directGameAccessUntil, directStreamAccessUntil } from '../lib/direct-access-window';
import { seasonPassAccessUntil } from '../lib/season-pass';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { getMarketplaceConfig, verifyMarketplaceWebhookSignatures } from '../lib/marketplace';
import { getEmailProvider } from '../lib/email';
import { LedgerRepository } from '../repositories/implementations/LedgerRepository';
import { OwnerAccountRepository } from '../repositories/implementations/OwnerAccountRepository';
import { EntitlementRepository } from '../repositories/implementations/EntitlementRepository';
import { PurchaseRepository } from '../repositories/implementations/PurchaseRepository';
import { LedgerService } from '../services/LedgerService';
import { MarketplaceStoreService, type IMarketplaceStorePayments } from '../services/MarketplaceStoreService';
import { PurchaseFulfillmentService } from '../services/PurchaseFulfillmentService';
import { ReceiptService } from '../services/ReceiptService';
import { calculateMarketplaceSplit } from '../utils/feeCalculator';

const router = express.Router();
const APP_URL = process.env.APP_URL || 'https://fieldview.live';
/**
 * Event v1 carries the purchase id as `buyer.userId` (the connect buy link's
 * `user`), the payment as `refs.paymentId`, and the platform fee as
 * `money.feeCents`. Older deliveries put them under `data`.
 */
export interface MarketplaceWebhookEvent {
  id?: string;
  type?: string;
  buyer?: { userId?: string | null } | null;
  money?: { amountCents?: number | null; feeCents?: number | null; refundedCents?: number | null } | null;
  refs?: { paymentId?: string | null } | null;
  seller?: { key?: string | null; chargesEnabled?: boolean } | null;
  data?: {
    reference_id?: string;
    payment_id?: string;
    paymentId?: string;
    amount_cents?: number;
    app_fee_cents?: number;
    processor_fee_cents?: number;
    object?: Record<string, unknown>;
  };
}

let fulfillmentInstance: PurchaseFulfillmentService | null = null;

function getFulfillment(): PurchaseFulfillmentService {
  if (!fulfillmentInstance) {
    const purchaseRepo = new PurchaseRepository(prisma);
    const entitlementRepo = new EntitlementRepository(prisma);
    const ledgerRepo = new LedgerRepository(prisma);
    const ownerRepo = new OwnerAccountRepository(prisma);
    const ledgerService = new LedgerService(ledgerRepo, ownerRepo);
    const receiptService = new ReceiptService(getEmailProvider(), APP_URL);
    fulfillmentInstance = new PurchaseFulfillmentService(
      purchaseRepo,
      entitlementRepo,
      entitlementRepo,
      ledgerService,
      ledgerRepo,
      receiptService,
    );
  }
  return fulfillmentInstance;
}

export function setPurchaseFulfillmentService(service: PurchaseFulfillmentService): void {
  fulfillmentInstance = service;
}

type MarketplaceRefunder = Pick<IMarketplaceStorePayments, 'refund'>;
let refunderInstance: MarketplaceRefunder | null = null;

function getRefunder(): MarketplaceRefunder {
  if (!refunderInstance) {
    refunderInstance = new MarketplaceStoreService(getMarketplaceConfig());
  }
  return refunderInstance;
}

export function setMarketplaceRefunder(refunder: MarketplaceRefunder): void {
  refunderInstance = refunder;
}

// Statuses in which the parent already has what they paid for, so another
// payment for the same purchase is a double charge to give back.
const ALREADY_PAID_STATUSES = new Set(['paid', 'partially_refunded']);

function paymentIdFromEvent(event: MarketplaceWebhookEvent): string | undefined {
  const data = event.data;
  const fromObject = data?.object as { payment_id?: string; id?: string } | undefined;
  return (
    event.refs?.paymentId ||
    data?.payment_id ||
    data?.paymentId ||
    (typeof fromObject?.payment_id === 'string' ? fromObject.payment_id : undefined) ||
    (typeof fromObject?.id === 'string' ? fromObject.id : undefined)
  );
}

function referenceIdFromEvent(event: MarketplaceWebhookEvent): string | undefined {
  const data = event.data;
  const fromObject = data?.object as { reference_id?: string } | undefined;
  return event.buyer?.userId || data?.reference_id || fromObject?.reference_id;
}

// Not marketplace.checkout.completed: for a one-time purchase the relay sends it only
// when Stripe has not collected the money yet (payment_status !== 'paid'). The money
// is confirmed by a later purchase.paid; unlocking on checkout.completed gives it away.
const PAID_TYPES = new Set(['marketplace.purchase.paid', 'marketplace.payment.completed']);
// A purchase that can still be fulfilled. 'failed' is here because an abandoned
// session's expiry marks the purchase failed even if the parent then paid on another.
const FULFILLABLE_STATUSES = new Set(['created', 'failed']);
const FAILED_TYPES = new Set([
  'marketplace.purchase.failed',
  'marketplace.checkout.expired',
  'marketplace.checkout.failed',
  'marketplace.payment.failed',
]);
const REFUNDED_TYPES = new Set([
  'marketplace.purchase.refunded',
  'marketplace.refund.completed',
  'marketplace.refund.updated',
]);

router.post('/marketplace', (req, res, next) => {
  void (async () => {
    try {
      const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;
      const bodyString = rawBody ? rawBody.toString('utf8') : JSON.stringify(req.body);
      const signatures = {
        connect: req.headers['x-connect-signature'] as string | undefined,
        noctusoft: req.headers['x-noctusoft-signature'] as string | undefined,
        relay: req.headers['x-relay-signature'] as string | undefined,
      };

      if (!verifyMarketplaceWebhookSignatures(bodyString, signatures)) {
        return res.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid marketplace signature' } });
      }

      const event = JSON.parse(bodyString) as MarketplaceWebhookEvent;
      logger.info({ type: event.type }, 'Marketplace webhook received');

      const purchaseRepo = new PurchaseRepository(prisma);
      const fulfillment = getFulfillment();

      if (event.type && PAID_TYPES.has(event.type)) {
        const referenceId = referenceIdFromEvent(event);
        const paymentId = paymentIdFromEvent(event);
        if (!referenceId || !paymentId) {
          return res.status(200).json({ received: true });
        }

        const purchase = await purchaseRepo.getById(referenceId);
        if (!purchase) {
          return res.status(200).json({ received: true });
        }
        // The relay redelivers an event whose first delivery failed partway (e.g. the
        // purchase was marked paid but the entitlement wasn't created). Let it through
        // so fulfillment can finish; fulfillment is idempotent.
        const redeliveryOfRecordedPayment =
          purchase.status === 'paid' && purchase.paymentProviderPaymentId === paymentId;
        if (!FULFILLABLE_STATUSES.has(purchase.status) && !redeliveryOfRecordedPayment) {
          if (purchase.paymentProviderPaymentId && purchase.paymentProviderPaymentId !== paymentId) {
            // The parent paid twice for one purchase (e.g. Pay, back, Pay). Access is
            // already granted by the first payment, so give the second one back.
            const detail = {
              purchaseId: purchase.id,
              firstPaymentId: purchase.paymentProviderPaymentId,
              secondPaymentId: paymentId,
              amountCents: event.money?.amountCents ?? purchase.amountCents,
            };
            const sellerKey = event.seller?.key || (req.headers['x-connect-seller-key'] as string | undefined);
            if (ALREADY_PAID_STATUSES.has(purchase.status) && sellerKey) {
              try {
                await getRefunder().refund({
                  sellerKey,
                  paymentId,
                  amountCents: detail.amountCents,
                  // Keyed by the payment, so a redelivered event never refunds twice.
                  refundId: `dup-${paymentId}`,
                  reason: 'duplicate',
                });
                logger.warn(detail, 'DUPLICATE_CHARGE refunded: second payment for an already-paid purchase');
              } catch (refundError) {
                logger.error({ ...detail, refundError }, 'DUPLICATE_CHARGE: automatic refund failed; refund the second payment by hand');
              }
            } else {
              logger.error(detail, 'DUPLICATE_CHARGE: second payment for a purchase; refund the second payment by hand');
            }
          }
          return res.status(200).json({ received: true });
        }

        const splitEstimate = calculateMarketplaceSplit(purchase.amountCents, purchase.platformFeeBps ?? undefined);
        const appFee = event.money?.feeCents ?? event.data?.app_fee_cents;
        const processorFee = event.data?.processor_fee_cents;
        const platformFeeCents = typeof appFee === 'number' ? appFee : splitEstimate.platformFeeCents;
        const processorFeeCents = typeof processorFee === 'number' ? processorFee : splitEstimate.processorFeeCents;
        const ownerNetCents = purchase.amountCents - platformFeeCents - processorFeeCents;

        const viewer = await prisma.viewerIdentity.findUnique({
          where: { id: purchase.viewerId },
          select: { email: true },
        });

        let accessUntil: Date | undefined;
        if (purchase.seasonPass && purchase.directStreamId) {
          // A season pass opens every game until the season ends.
          const stream = await prisma.directStream.findUnique({
            where: { id: purchase.directStreamId },
            select: { seasonEndsAt: true },
          });
          if (stream?.seasonEndsAt) accessUntil = seasonPassAccessUntil(stream.seasonEndsAt);
        } else if (purchase.directStreamEventId) {
          // A ticket for one game lasts as long as that game does.
          const game = await prisma.directStreamEvent.findUnique({
            where: { id: purchase.directStreamEventId },
            select: { scheduledStartAt: true, scheduledEndAt: true },
          });
          if (game) accessUntil = directGameAccessUntil(new Date(), game);
        } else if (purchase.directStreamId) {
          const stream = await prisma.directStream.findUnique({
            where: { id: purchase.directStreamId },
            select: {
              scheduledStartAt: true,
              events: { where: { status: 'active' }, select: { scheduledStartAt: true } },
            },
          });
          if (stream) {
            accessUntil = directStreamAccessUntil(new Date(), [
              stream.scheduledStartAt,
              ...stream.events.map((e) => e.scheduledStartAt),
            ]);
          }
        }

        await fulfillment.fulfillPaidPurchase({
          purchase,
          paymentId,
          split: { platformFeeCents, processorFeeCents, ownerNetCents },
          viewerEmail: viewer?.email,
          accessUntil,
        });
      }

      if (event.type && FAILED_TYPES.has(event.type)) {
        const referenceId = referenceIdFromEvent(event);
        if (referenceId) {
          const purchase = await purchaseRepo.getById(referenceId);
          if (purchase && purchase.status === 'created') {
            await purchaseRepo.update(referenceId, { status: 'failed', failedAt: new Date() });
          }
        }
      }

      if (event.type && REFUNDED_TYPES.has(event.type)) {
        const paymentId = paymentIdFromEvent(event);
        if (paymentId) {
          const purchase = await purchaseRepo.getByPaymentProviderId(paymentId);
          if (purchase) {
            // money.refundedCents is the total refunded so far; without it, assume a full refund.
            const refundedCents = event.money?.refundedCents;
            const isPartial = typeof refundedCents === 'number' && refundedCents < purchase.amountCents;
            await purchaseRepo.update(purchase.id, {
              status: isPartial ? 'partially_refunded' : 'refunded',
              refundedAt: new Date(),
            });
            // A full refund ends access; a partial refund keeps it.
            if (!isPartial) {
              const entitlementRepo = new EntitlementRepository(prisma);
              const entitlement = await entitlementRepo.getByPurchaseId(purchase.id);
              if (entitlement && entitlement.status !== 'revoked') {
                await entitlementRepo.update(entitlement.id, { status: 'revoked', revokedAt: new Date() });
              }
            }
          }
        }
      }

      const sellerReady =
        event.type === 'seller.onboarded' ||
        event.type === 'seller.connected' ||
        (event.type === 'seller.updated' && event.seller?.chargesEnabled === true);
      if (sellerReady) {
        const sellerKey = event.seller?.key || (req.headers['x-connect-seller-key'] as string | undefined);
        if (sellerKey) {
          const ownerRepo = new OwnerAccountRepository(prisma);
          const owner = await ownerRepo.findById(sellerKey);
          if (owner) {
            await ownerRepo.update(owner.id, {
              marketplaceSellerKey: sellerKey,
              paymentsConnectedAt: owner.paymentsConnectedAt ?? new Date(),
            });
          }
        }
      }

      // The seller can no longer take charges: the coach is not payment-ready,
      // so viewers see "Payments unavailable" instead of a checkout that fails.
      const sellerBlocked =
        event.type === 'seller.disconnected' ||
        (event.type === 'seller.updated' && event.seller?.chargesEnabled === false);
      if (sellerBlocked) {
        const sellerKey = event.seller?.key || (req.headers['x-connect-seller-key'] as string | undefined);
        if (sellerKey) {
          const ownerRepo = new OwnerAccountRepository(prisma);
          const owner = await ownerRepo.findById(sellerKey);
          if (owner?.paymentsConnectedAt) {
            await ownerRepo.update(owner.id, { paymentsConnectedAt: null });
          }
        }
      }

      res.status(200).json({ received: true });
    } catch (error) {
      next(error);
    }
  })();
});

export function createMarketplaceWebhookRouter(): Router {
  return router;
}

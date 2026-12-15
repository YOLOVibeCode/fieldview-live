import crypto from 'crypto';

import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';

const getById = vi.fn();
const update = vi.fn();
const getByPaymentProviderId = vi.fn();
const ownerFindById = vi.fn();
const ownerUpdate = vi.fn();
const entitlementGetByPurchaseId = vi.fn();
const entitlementUpdate = vi.fn();

const directStreamFindUnique = vi.fn();
const eventFindUnique = vi.fn();

vi.mock('../../lib/prisma', () => ({
  prisma: {
    viewerIdentity: { findUnique: vi.fn().mockResolvedValue({ email: 'viewer@example.com' }) },
    directStream: { findUnique: (...args: unknown[]) => directStreamFindUnique(...args) },
    directStreamEvent: { findUnique: (...args: unknown[]) => eventFindUnique(...args) },
  },
}));

vi.mock('../../repositories/implementations/PurchaseRepository', () => ({
  PurchaseRepository: vi.fn().mockImplementation(() => ({ getById, update, getByPaymentProviderId })),
}));

vi.mock('../../repositories/implementations/OwnerAccountRepository', () => ({
  OwnerAccountRepository: vi.fn().mockImplementation(() => ({ findById: ownerFindById, update: ownerUpdate })),
}));

vi.mock('../../repositories/implementations/EntitlementRepository', () => ({
  EntitlementRepository: vi.fn().mockImplementation(() => ({
    getByPurchaseId: entitlementGetByPurchaseId,
    update: entitlementUpdate,
  })),
}));

import type { PurchaseFulfillmentService } from '../../services/PurchaseFulfillmentService';
import {
  createMarketplaceWebhookRouter,
  setMarketplaceRefunder,
  setPurchaseFulfillmentService,
} from '../webhooks.marketplace';

const CALLBACK = 'http://127.0.0.1/api/webhooks/marketplace';
const fulfillPaidPurchase = vi.fn().mockResolvedValue({});
const storeRefund = vi.fn().mockResolvedValue(undefined);

function app() {
  const a = express();
  a.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  a.use('/api/webhooks', createMarketplaceWebhookRouter());
  return a;
}

function v1(type: string, over: Record<string, unknown> = {}) {
  return JSON.stringify({
    id: 'rel_evt_1',
    type,
    version: 1,
    store: 'fieldview@owner_1',
    product: 'fieldview',
    mode: 'test',
    occurredAt: '2026-09-27T16:00:00Z',
    buyer: { userId: 'purchase_1', email: 'viewer@example.com' },
    item: null,
    money: { amountCents: 500, currency: 'USD', refundedCents: 0, feeCents: 50 },
    refs: { orderId: 'ord_1', paymentId: 'pay_1', subscriptionId: null, refundId: null, disputeId: null },
    subscription: null,
    seller: { ref: 'sel_1', key: 'owner_1', status: 'active', chargesEnabled: true, payoutsEnabled: true, requirementsDue: [] },
    action: null,
    entitlements: {},
    ...over,
  });
}

function send(body: string, secret = 'connect') {
  return request(app())
    .post('/api/webhooks/marketplace')
    .set('Content-Type', 'application/json')
    .set('x-noctusoft-signature', crypto.createHmac('sha256', secret).update(body).digest('hex'))
    .set('x-relay-signature', crypto.createHmac('sha256', secret).update(CALLBACK + body).digest('base64'))
    .send(body);
}

describe('POST /api/webhooks/marketplace (event v1)', () => {
  beforeEach(() => {
    vi.stubEnv('FIELDVIEW_WEBHOOK_SECRET', 'connect');
    vi.stubEnv('FIELDVIEW_WEBHOOK_CALLBACK_URL', CALLBACK);
    getById.mockReset();
    update.mockReset();
    getByPaymentProviderId.mockReset();
    ownerFindById.mockReset();
    ownerUpdate.mockReset();
    entitlementGetByPurchaseId.mockReset();
    entitlementUpdate.mockReset();
    fulfillPaidPurchase.mockClear();
    setPurchaseFulfillmentService({ fulfillPaidPurchase } as unknown as PurchaseFulfillmentService);
    storeRefund.mockClear();
    setMarketplaceRefunder({ refund: storeRefund });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fulfills the purchase named by buyer.userId with the payment ref and the platform fee', async () => {
    getById.mockResolvedValue({ id: 'purchase_1', status: 'created', amountCents: 500, viewerId: 'v1' });
    const res = await send(v1('marketplace.purchase.paid'));
    expect(res.status).toBe(200);
    expect(getById).toHaveBeenCalledWith('purchase_1');
    const [input] = fulfillPaidPurchase.mock.calls[0] as [
      { paymentId: string; split: { platformFeeCents: number }; viewerEmail?: string },
    ];
    expect(input.paymentId).toBe('pay_1');
    expect(input.split.platformFeeCents).toBe(50);
    expect(input.viewerEmail).toBe('viewer@example.com');
  });

  it('does not fulfill a purchase that is no longer pending', async () => {
    getById.mockResolvedValue({ id: 'purchase_1', status: 'paid', amountCents: 500, viewerId: 'v1' });
    const res = await send(v1('marketplace.purchase.paid'));
    expect(res.status).toBe(200);
    expect(fulfillPaidPurchase).not.toHaveBeenCalled();
  });

  it('marks the purchase failed on marketplace.purchase.failed', async () => {
    getById.mockResolvedValue({ id: 'purchase_1', status: 'created', amountCents: 500, viewerId: 'v1' });
    const res = await send(v1('marketplace.purchase.failed'));
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith('purchase_1', expect.objectContaining({ status: 'failed' }));
  });

  it('marks a partial refund as partially_refunded', async () => {
    getByPaymentProviderId.mockResolvedValue({ id: 'purchase_1', status: 'paid', amountCents: 500 });
    const res = await send(
      v1('marketplace.refund.completed', {
        money: { amountCents: 500, currency: 'USD', refundedCents: 200, feeCents: 50 },
      }),
    );
    expect(res.status).toBe(200);
    expect(getByPaymentProviderId).toHaveBeenCalledWith('pay_1');
    expect(update).toHaveBeenCalledWith('purchase_1', expect.objectContaining({ status: 'partially_refunded' }));
  });

  it('marks a full refund as refunded', async () => {
    getByPaymentProviderId.mockResolvedValue({ id: 'purchase_1', status: 'paid', amountCents: 500 });
    const res = await send(
      v1('marketplace.refund.completed', {
        money: { amountCents: 500, currency: 'USD', refundedCents: 500, feeCents: 50 },
      }),
    );
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith('purchase_1', expect.objectContaining({ status: 'refunded' }));
  });

  it('revokes access on a full refund', async () => {
    getByPaymentProviderId.mockResolvedValue({ id: 'purchase_1', status: 'paid', amountCents: 500 });
    entitlementGetByPurchaseId.mockResolvedValue({ id: 'ent_1', status: 'active' });
    const res = await send(
      v1('marketplace.refund.completed', {
        money: { amountCents: 500, currency: 'USD', refundedCents: 500, feeCents: 50 },
      }),
    );
    expect(res.status).toBe(200);
    expect(entitlementUpdate).toHaveBeenCalledWith('ent_1', expect.objectContaining({ status: 'revoked' }));
  });

  it('keeps access on a partial refund', async () => {
    getByPaymentProviderId.mockResolvedValue({ id: 'purchase_1', status: 'paid', amountCents: 500 });
    entitlementGetByPurchaseId.mockResolvedValue({ id: 'ent_1', status: 'active' });
    await send(
      v1('marketplace.refund.completed', {
        money: { amountCents: 500, currency: 'USD', refundedCents: 200, feeCents: 50 },
      }),
    );
    expect(entitlementUpdate).not.toHaveBeenCalled();
  });

  it('marks the coach not ready when their seller can no longer take charges', async () => {
    ownerFindById.mockResolvedValue({ id: 'owner_1', paymentsConnectedAt: new Date() });
    const res = await send(
      v1('seller.updated', {
        buyer: null,
        seller: { ref: 'sel_1', key: 'owner_1', status: 'restricted', chargesEnabled: false, payoutsEnabled: false, requirementsDue: [] },
      }),
    );
    expect(res.status).toBe(200);
    expect(ownerUpdate).toHaveBeenCalledWith('owner_1', { paymentsConnectedAt: null });
  });

  it('marks the coach ready again when charges are re-enabled', async () => {
    ownerFindById.mockResolvedValue({ id: 'owner_1', paymentsConnectedAt: null });
    await send(v1('seller.updated', { buyer: null }));
    expect(ownerUpdate).toHaveBeenCalledWith(
      'owner_1',
      expect.objectContaining({ paymentsConnectedAt: expect.any(Date) as Date }),
    );
  });

  it('rejects an event signed with another key', async () => {
    const res = await send(v1('marketplace.purchase.paid'), 'wrong');
    expect(res.status).toBe(401);
    expect(fulfillPaidPurchase).not.toHaveBeenCalled();
  });

  // The relay sends checkout.completed for a one-time purchase only when Stripe has
  // not collected the money yet (payment_status !== 'paid', e.g. bank debit). The
  // money is confirmed later by purchase.paid; unlocking now gives the game away.
  it('does not unlock on marketplace.checkout.completed (payment still pending)', async () => {
    getById.mockResolvedValue({ id: 'purchase_1', status: 'created', amountCents: 500, viewerId: 'v1' });
    const res = await send(v1('marketplace.checkout.completed'));
    expect(res.status).toBe(200);
    expect(fulfillPaidPurchase).not.toHaveBeenCalled();
  });

  // An abandoned Stripe session expires and marks the purchase failed; if the parent
  // paid on another session for the same purchase, that money must still unlock.
  it('fulfills a paid event for a purchase that an expired session marked failed', async () => {
    getById.mockResolvedValue({ id: 'purchase_1', status: 'failed', amountCents: 500, viewerId: 'v1' });
    const res = await send(v1('marketplace.purchase.paid'));
    expect(res.status).toBe(200);
    expect(fulfillPaidPurchase).toHaveBeenCalledTimes(1);
  });

  it('keeps a parent who bought days ahead unlocked through the scheduled game', async () => {
    const gameStart = new Date(Date.now() + 72 * 60 * 60 * 1000);
    getById.mockResolvedValue({
      id: 'purchase_1',
      status: 'created',
      amountCents: 500,
      viewerId: 'v1',
      directStreamId: 'ds_1',
    });
    directStreamFindUnique.mockResolvedValue({ scheduledStartAt: null, events: [{ scheduledStartAt: gameStart }] });
    await send(v1('marketplace.purchase.paid'));
    const [input] = fulfillPaidPurchase.mock.calls[0] as [{ accessUntil?: Date }];
    expect(input.accessUntil?.getTime()).toBe(gameStart.getTime() + 6 * 60 * 60 * 1000);
  });

  it('keeps a ticket for one game good until two hours after that game ends', async () => {
    const start = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    getById.mockResolvedValue({
      id: 'purchase_1',
      status: 'created',
      amountCents: 500,
      viewerId: 'v1',
      directStreamId: 'ds_1',
      directStreamEventId: 'game_1',
    });
    directStreamFindUnique.mockClear();
    eventFindUnique.mockResolvedValue({ scheduledStartAt: start, scheduledEndAt: end });
    await send(v1('marketplace.purchase.paid'));
    const [input] = fulfillPaidPurchase.mock.calls[0] as [{ accessUntil?: Date }];
    expect(input.accessUntil?.getTime()).toBe(end.getTime() + 2 * 60 * 60 * 1000);
    expect(eventFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'game_1' } }));
    expect(directStreamFindUnique).not.toHaveBeenCalled();
  });

  it('keeps a season pass good until two hours after the season ends', async () => {
    const seasonEnd = new Date(Date.now() + 80 * 24 * 60 * 60 * 1000);
    getById.mockResolvedValue({
      id: 'purchase_1',
      status: 'created',
      amountCents: 3500,
      viewerId: 'v1',
      directStreamId: 'ds_1',
      directStreamEventId: null,
      seasonPass: true,
    });
    directStreamFindUnique.mockResolvedValue({ seasonEndsAt: seasonEnd, scheduledStartAt: null, events: [] });
    await send(v1('marketplace.purchase.paid'));
    const [input] = fulfillPaidPurchase.mock.calls[0] as [{ accessUntil?: Date }];
    expect(input.accessUntil?.getTime()).toBe(seasonEnd.getTime() + 2 * 60 * 60 * 1000);
  });

  // Pay, back, Pay can create two Stripe sessions for one purchase. The parent
  // already has access from the first payment, so the second is given back.
  it('refunds a second payment for an already-paid purchase', async () => {
    getById.mockResolvedValue({
      id: 'purchase_1',
      status: 'paid',
      amountCents: 500,
      viewerId: 'v1',
      paymentProviderPaymentId: 'pay_first',
    });
    const res = await send(v1('marketplace.purchase.paid', {
      refs: { orderId: 'ord_2', paymentId: 'pay_second', subscriptionId: null, refundId: null, disputeId: null },
    }));
    expect(res.status).toBe(200);
    expect(fulfillPaidPurchase).not.toHaveBeenCalled();
    expect(storeRefund).toHaveBeenCalledWith(
      expect.objectContaining({ sellerKey: 'owner_1', paymentId: 'pay_second', amountCents: 500, refundId: 'dup-pay_second' }),
    );
  });

  it('does not refund a repeat of the same payment', async () => {
    getById.mockResolvedValue({
      id: 'purchase_1',
      status: 'paid',
      amountCents: 500,
      viewerId: 'v1',
      paymentProviderPaymentId: 'pay_1',
    });
    await send(v1('marketplace.purchase.paid'));
    expect(storeRefund).not.toHaveBeenCalled();
  });

  // The first delivery marked the purchase paid, then failed before the parent got
  // access. The relay's retry must finish the job, not stop at "already paid".
  it('finishes fulfillment when the same payment is delivered again', async () => {
    getById.mockResolvedValue({
      id: 'purchase_1',
      status: 'paid',
      amountCents: 500,
      viewerId: 'v1',
      paymentProviderPaymentId: 'pay_1',
    });
    const res = await send(v1('marketplace.purchase.paid'));
    expect(res.status).toBe(200);
    expect(fulfillPaidPurchase).toHaveBeenCalledTimes(1);
    const [input] = fulfillPaidPurchase.mock.calls[0] as [{ paymentId: string }];
    expect(input.paymentId).toBe('pay_1');
  });

  it('does not re-fulfill a refunded purchase when its payment is delivered again', async () => {
    getById.mockResolvedValue({
      id: 'purchase_1',
      status: 'refunded',
      amountCents: 500,
      viewerId: 'v1',
      paymentProviderPaymentId: 'pay_1',
    });
    await send(v1('marketplace.purchase.paid'));
    expect(fulfillPaidPurchase).not.toHaveBeenCalled();
    expect(storeRefund).not.toHaveBeenCalled();
  });

  it('marks the coach not ready when their seller disconnects', async () => {
    ownerFindById.mockResolvedValue({ id: 'owner_1', paymentsConnectedAt: new Date() });
    const res = await send(
      v1('seller.disconnected', {
        buyer: null,
        seller: { ref: 'sel_1', key: 'owner_1', status: 'disconnected', chargesEnabled: false, payoutsEnabled: false, requirementsDue: [] },
      }),
    );
    expect(res.status).toBe(200);
    expect(ownerUpdate).toHaveBeenCalledWith('owner_1', { paymentsConnectedAt: null });
  });
});

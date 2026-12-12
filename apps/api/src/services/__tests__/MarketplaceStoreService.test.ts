/**
 * Contract tests: FieldView's marketplace adapter must speak the relay's Connect Hub
 * contract (noctusoft-relay docs/api/store/README.md, "Marketplace"). The fake relay
 * below answers ONLY the documented routes, so any invented path fails loudly.
 */

/* eslint-disable @typescript-eslint/no-unsafe-assignment -- Jest asymmetric matchers are typed `any` */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '../../lib/errors';
import { MarketplaceStoreService } from '../MarketplaceStoreService';

const config = { storeBaseUrl: 'https://store.test', productKey: 'fieldview', apiKey: 'nsk_test_key' };
const SELLER = '/connect/fieldview/recipients/owner-1';
const SECRET = 'connect-signing-key';

interface Call {
  url: string;
  path: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | undefined;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A fake relay that answers only the documented Connect Hub routes. */
function fakeRelay(routes: Record<string, (call: Call) => Response>) {
  const calls: Call[] = [];
  const respond = (input: RequestInfo | URL, init?: RequestInit): Response => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    const rawHeaders = (init?.headers as Record<string, string> | undefined) || {};
    const headers = Object.fromEntries(Object.entries(rawHeaders).map(([k, v]) => [k.toLowerCase(), v]));
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    const path = new URL(url).pathname;
    const call: Call = { url, path, method, headers, body };
    calls.push(call);
    const handler = routes[`${method} ${path}`];
    if (!handler) return json(404, { code: 'NOT_FOUND', error: `The relay has no route ${method} ${path}` });
    return handler(call);
  };
  const fetchFn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(respond(input, init)));
  return { fetchFn: fetchFn as unknown as typeof fetch, calls };
}

const sellerView = (over: Record<string, unknown> = {}) => ({
  sellerKey: 'owner-1',
  sellerRef: 'sel_1',
  mode: 'live',
  status: 'active',
  chargesEnabled: true,
  payoutsEnabled: true,
  agreementVersion: 'v1',
  agreementAcceptedAt: '2026-11-07T00:00:00.000Z',
  ...over,
});

function service(fetchFn: typeof fetch, over: Partial<typeof config> = {}) {
  return new MarketplaceStoreService({ ...config, ...over }, fetchFn);
}

beforeEach(() => {
  vi.stubEnv('FIELDVIEW_WEBHOOK_SECRET', SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('MarketplaceStoreService (relay Connect Hub contract)', () => {
  it('sends the relay key as x-api-key', async () => {
    const relay = fakeRelay({ [`GET ${SELLER}`]: () => json(200, sellerView()) });
    await service(relay.fetchFn).getSellerStatus('owner-1');
    expect(relay.calls[0]?.headers['x-api-key']).toBe('nsk_test_key');
  });

  it('refuses to run without a relay key instead of calling the relay', async () => {
    const relay = fakeRelay({});
    await expect(service(relay.fetchFn, { apiKey: '' }).getSellerStatus('owner-1')).rejects.toMatchObject({
      code: 'STORE_NOT_CONFIGURED',
      statusCode: 503,
    });
    expect(relay.calls).toHaveLength(0);
  });

  describe('acceptAgreement', () => {
    it('POSTs …/recipients/:seller/agreement with agreement_version', async () => {
      const relay = fakeRelay({
        [`POST ${SELLER}/agreement`]: (call) =>
          json(200, {
            recipient_key: 'owner-1',
            agreement_accepted_at: 1_762_473_600,
            agreement_version_accepted: call.body?.agreement_version,
          }),
      });
      const result = await service(relay.fetchFn).acceptAgreement('owner-1', 'v1');
      expect(relay.calls[0]?.body).toEqual({ agreement_version: 'v1' });
      expect(result).toEqual({ version: 'v1', acceptedAt: expect.any(String) });
    });
  });

  describe('buildOnboardingUrl', () => {
    it('POSTs …/recipients/:seller/onboard and returns the relay link', async () => {
      const relay = fakeRelay({
        [`POST ${SELLER}/onboard`]: () =>
          json(200, { url: 'https://store.test/connect/fieldview/onboard?state=abc', expiresAt: '2026-11-08T00:00:00Z' }),
      });
      const url = await service(relay.fetchFn).buildOnboardingUrl('owner-1', 'https://fieldview.live/owners/payments', {
        email: 'coach@example.com',
        productDescription: 'Paid live-stream access on FieldView.Live',
      });
      expect(url).toBe('https://store.test/connect/fieldview/onboard?state=abc');
      expect(relay.calls[0]?.body).toEqual({
        returnUrl: 'https://fieldview.live/owners/payments',
        email: 'coach@example.com',
        productDescription: 'Paid live-stream access on FieldView.Live',
      });
    });

    it('surfaces the relay refusal when the agreement is not accepted (428 AGREEMENT_REQUIRED)', async () => {
      const relay = fakeRelay({
        [`POST ${SELLER}/onboard`]: () =>
          json(428, { code: 'AGREEMENT_REQUIRED', error: 'The seller must accept the marketplace agreement first.' }),
      });
      const err = await service(relay.fetchFn)
        .buildOnboardingUrl('owner-1', 'https://fieldview.live/owners/payments')
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({ code: 'AGREEMENT_REQUIRED', statusCode: 428 });
    });
  });

  describe('getSellerStatus', () => {
    it('GETs …/recipients/:seller and maps a charges-enabled seller to connected', async () => {
      const relay = fakeRelay({ [`GET ${SELLER}`]: () => json(200, sellerView()) });
      const status = await service(relay.fetchFn).getSellerStatus('owner-1');
      expect(relay.calls[0]?.method).toBe('GET');
      expect(status).toEqual({
        exists: true,
        connected: true,
        status: 'active',
        chargesEnabled: true,
        payoutsEnabled: true,
        sellerRef: 'sel_1',
        mode: 'live',
        agreementAccepted: true,
        agreementVersion: 'v1',
        agreementAcceptedAt: '2026-11-07T00:00:00.000Z',
      });
    });

    it('is not connected while the seller is pending at the provider', async () => {
      const relay = fakeRelay({
        [`GET ${SELLER}`]: () => json(200, sellerView({ status: 'pending', chargesEnabled: false, payoutsEnabled: false })),
      });
      const status = await service(relay.fetchFn).getSellerStatus('owner-1');
      expect(status.exists).toBe(true);
      expect(status.connected).toBe(false);
      expect(status.agreementAccepted).toBe(true);
    });

    it('is "not started" when the relay has no recipient yet (404), without throwing', async () => {
      const relay = fakeRelay({
        [`GET ${SELLER}`]: () => json(404, { code: 'RECIPIENT_NOT_FOUND', error: 'no recipient: owner-1' }),
      });
      const status = await service(relay.fetchFn).getSellerStatus('owner-1');
      expect(status).toMatchObject({ exists: false, connected: false, agreementAccepted: false, status: null });
    });
  });

  describe('createCheckout (relay hosted checkout with FieldView\'s fee)', () => {
    const input = {
      sellerKey: 'owner-1',
      amountCents: 100,
      currency: 'USD',
      purchaseId: 'purchase-1',
      successUrl: 'https://fieldview.live/checkout/purchase-1/success',
      cancelUrl: 'https://fieldview.live/checkout/purchase-1/payment?cancelled=1',
      buyerEmail: 'parent@example.com',
      description: 'TCHS vs Rivals',
      feeBps: 500,
    };
    const hosted = (call: Call) =>
      json(200, { url: `https://store.test/c/${String(call.body?.idempotencyKey)}`, checkoutRef: `chk_${String(call.body?.idempotencyKey)}`, amountCents: call.body?.amountCents });

    it('POSTs …/recipients/:seller/charge with the purchase as the buyer, the return page and the fee', async () => {
      const relay = fakeRelay({ [`POST ${SELLER}/charge`]: hosted });
      const result = await service(relay.fetchFn).createCheckout(input);

      expect(relay.calls).toHaveLength(1);
      expect(relay.calls[0]?.headers['x-api-key']).toBe('nsk_test_key');
      expect(relay.calls[0]?.body).toEqual({
        userId: 'purchase-1',
        email: 'parent@example.com',
        amountCents: 100,
        currency: 'USD',
        returnUrl: 'https://fieldview.live/checkout/purchase-1/success',
        // A parent who backs out lands on the cancel page, not on "Processing Payment…".
        cancelUrl: 'https://fieldview.live/checkout/purchase-1/payment?cancelled=1',
        description: 'TCHS vs Rivals',
        feeBps: 500,
        idempotencyKey: expect.stringMatching(/^checkout-purchase-1-[0-9a-f]{12}$/),
      });
      expect(result.checkoutUrl).toMatch(/^https:\/\/store\.test\/c\//);
      expect(result.checkoutId).toMatch(/^chk_checkout-purchase-1-/);
      expect(result.paymentId).toBeNull();
    });

    it('sends a 0% fee as 0, not as "no fee given" (which would take the relay default)', async () => {
      const relay = fakeRelay({ [`POST ${SELLER}/charge`]: hosted });
      await service(relay.fetchFn).createCheckout({ ...input, feeBps: 0 });
      expect(relay.calls[0]?.body?.feeBps).toBe(0);
    });

    // The relay keys the Stripe session on the idempotency key, so a repeat Pay
    // click for the same purchase reopens the same session instead of a second one.
    it('uses the same idempotency key for the same purchase (Pay → back → Pay)', async () => {
      const relay = fakeRelay({ [`POST ${SELLER}/charge`]: hosted });
      const first = await service(relay.fetchFn).createCheckout(input);
      const second = await service(relay.fetchFn).createCheckout(input);
      expect(second.checkoutUrl).toBe(first.checkoutUrl);
      expect(relay.calls[1]?.body?.idempotencyKey).toBe(relay.calls[0]?.body?.idempotencyKey);
    });

    it('changes the key when the fee or the return page changes (Stripe refuses a reused key with new parameters)', async () => {
      const relay = fakeRelay({ [`POST ${SELLER}/charge`]: hosted });
      await service(relay.fetchFn).createCheckout(input);
      await service(relay.fetchFn).createCheckout({ ...input, feeBps: 1000 });
      await service(relay.fetchFn).createCheckout({ ...input, successUrl: 'https://fieldview.live/other' });
      const keys = relay.calls.map((c) => c.body?.idempotencyKey);
      expect(new Set(keys).size).toBe(3);
    });

    it('refuses a checkout without the buyer email, before calling the relay', async () => {
      const relay = fakeRelay({ [`POST ${SELLER}/charge`]: hosted });
      await expect(service(relay.fetchFn).createCheckout({ ...input, buyerEmail: undefined })).rejects.toMatchObject({
        code: 'BUYER_EMAIL_REQUIRED',
        statusCode: 400,
      });
      expect(relay.calls).toHaveLength(0);
    });

    it('surfaces a relay refusal (a fee above the product ceiling) with its code', async () => {
      const relay = fakeRelay({
        [`POST ${SELLER}/charge`]: () => json(400, { code: 'FEE_EXCEEDS_CEILING', error: 'feeBps 3500 is above this product\'s ceiling of 3000.' }),
      });
      await expect(service(relay.fetchFn).createCheckout({ ...input, feeBps: 3500 })).rejects.toBeInstanceOf(AppError);
    });

    it('fails clearly when the relay returns no checkout page', async () => {
      const relay = fakeRelay({ [`POST ${SELLER}/charge`]: () => json(200, { checkoutRef: 'chk_1' }) });
      await expect(service(relay.fetchFn).createCheckout(input)).rejects.toMatchObject({ code: 'STORE_ERROR' });
    });
  });

  describe('refund', () => {
    it('POSTs …/recipients/:seller/refunds with paymentRef, amountCents and idempotencyKey', async () => {
      const relay = fakeRelay({
        [`POST ${SELLER}/refunds`]: (call) =>
          json(200, { refundRef: 'ref_1', paymentRef: call.body?.paymentRef, status: 'succeeded', amountCents: call.body?.amountCents }),
      });
      await service(relay.fetchFn).refund({
        sellerKey: 'owner-1',
        paymentId: 'pay_1',
        amountCents: 500,
        refundId: 'refund-1',
        reason: 'Stream cancelled',
      });
      expect(relay.calls[0]?.body).toEqual({
        paymentRef: 'pay_1',
        amountCents: 500,
        idempotencyKey: 'refund-refund-1',
        reason: 'Stream cancelled',
      });
    });

    it('surfaces a relay refusal with its code', async () => {
      const relay = fakeRelay({
        [`POST ${SELLER}/refunds`]: () => json(404, { code: 'NOT_FOUND', error: 'payment not found' }),
      });
      await expect(
        service(relay.fetchFn).refund({ sellerKey: 'owner-1', paymentId: 'pay_x', amountCents: 500, refundId: 'r' }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND', statusCode: 404 });
    });
  });

  it('never calls a path the relay does not document', async () => {
    const relay = fakeRelay({
      [`POST ${SELLER}/agreement`]: () => json(200, { recipient_key: 'owner-1', agreement_accepted_at: 1, agreement_version_accepted: 'v1' }),
      [`POST ${SELLER}/onboard`]: () => json(200, { url: 'https://store.test/x', expiresAt: 'x' }),
      [`GET ${SELLER}`]: () => json(200, sellerView()),
      [`POST ${SELLER}/refunds`]: () => json(200, { refundRef: 'r', paymentRef: 'p', status: 'succeeded', amountCents: 1 }),
    });
    const svc = service(relay.fetchFn);
    await svc.acceptAgreement('owner-1', 'v1');
    await svc.buildOnboardingUrl('owner-1', 'https://fieldview.live/owners/payments');
    await svc.getSellerStatus('owner-1');
    await svc.refund({ sellerKey: 'owner-1', paymentId: 'p', amountCents: 1, refundId: 'r' });
    expect(relay.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `POST ${SELLER}/agreement`,
      `POST ${SELLER}/onboard`,
      `GET ${SELLER}`,
      `POST ${SELLER}/refunds`,
    ]);
    for (const c of relay.calls) {
      expect(c.path).not.toContain('/v1/');
      expect(c.path).not.toContain('/sellers/');
    }
  });
});

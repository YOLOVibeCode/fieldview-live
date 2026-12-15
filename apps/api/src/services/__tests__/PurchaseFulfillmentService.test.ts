import type { Purchase } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PurchaseFulfillmentService } from '../PurchaseFulfillmentService';

vi.mock('../../lib/receipt-stream-url', () => ({
  buildReceiptLink: vi
    .fn()
    .mockResolvedValue({ url: 'https://fieldview.live/direct/team/game-1?access=tok', title: 'Team vs Rival' }),
}));

const split = { platformFeeCents: 25, processorFeeCents: 45, ownerNetCents: 430 };

function purchase(over: Partial<Purchase> = {}): Purchase {
  return {
    id: 'purchase_1',
    amountCents: 500,
    currency: 'USD',
    status: 'created',
    paymentProviderPaymentId: null,
    ...over,
  } as Purchase;
}

function setup() {
  const purchaseWriter = { update: vi.fn().mockResolvedValue({}) };
  const entitlementReader = { getByPurchaseId: vi.fn().mockResolvedValue(null) };
  const entitlementWriter = {
    create: vi.fn().mockImplementation((data: { tokenId: string }) => Promise.resolve({ id: 'ent_1', ...data })),
  };
  const ledgerService = { createPurchaseLedgerEntries: vi.fn().mockResolvedValue(undefined) };
  const ledgerReader = { findByReference: vi.fn().mockResolvedValue([]) };
  const receiptService = { sendPurchaseReceipt: vi.fn().mockResolvedValue(undefined) };
  const service = new PurchaseFulfillmentService(
    purchaseWriter as never,
    entitlementReader as never,
    entitlementWriter as never,
    ledgerService as never,
    ledgerReader as never,
    receiptService as never,
  );
  return { service, purchaseWriter, entitlementReader, entitlementWriter, ledgerService, ledgerReader, receiptService };
}

describe('PurchaseFulfillmentService.fulfillPaidPurchase', () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => {
    s = setup();
  });

  it('marks a new payment paid, writes the ledger, grants access and sends the receipt', async () => {
    const out = await s.service.fulfillPaidPurchase({
      purchase: purchase(),
      paymentId: 'pay_1',
      split,
      viewerEmail: 'parent@example.com',
    });
    expect(s.purchaseWriter.update).toHaveBeenCalledWith('purchase_1', expect.objectContaining({ status: 'paid', paymentProviderPaymentId: 'pay_1' }));
    expect(s.ledgerService.createPurchaseLedgerEntries).toHaveBeenCalledTimes(1);
    expect(s.entitlementWriter.create).toHaveBeenCalledTimes(1);
    expect(s.receiptService.sendPurchaseReceipt).toHaveBeenCalledTimes(1);
    // The receipt names the game and links to its page.
    expect(s.receiptService.sendPurchaseReceipt).toHaveBeenCalledWith(
      expect.objectContaining({
        streamUrl: 'https://fieldview.live/direct/team/game-1?access=tok',
        itemTitle: 'Team vs Rival',
      }),
    );
    expect(out.entitlementToken).toMatch(/^[0-9a-f]{64}$/);
  });

  // An earlier delivery marked the purchase paid and then failed: the retry
  // must create the missing entitlement without rewriting the paid purchase.
  it('grants the missing access on a retry without rewriting the purchase', async () => {
    s.ledgerReader.findByReference.mockResolvedValue([{ id: 'led_1' }]);
    const out = await s.service.fulfillPaidPurchase({
      purchase: purchase({ status: 'paid', paymentProviderPaymentId: 'pay_1' }),
      paymentId: 'pay_1',
      split,
    });
    expect(s.purchaseWriter.update).not.toHaveBeenCalled();
    expect(s.ledgerService.createPurchaseLedgerEntries).not.toHaveBeenCalled();
    expect(s.entitlementWriter.create).toHaveBeenCalledTimes(1);
    expect(out.entitlementToken).toBeDefined();
  });

  it('returns the existing access on a repeat delivery and sends no second receipt', async () => {
    s.ledgerReader.findByReference.mockResolvedValue([{ id: 'led_1' }]);
    s.entitlementReader.getByPurchaseId.mockResolvedValue({ tokenId: 'tok_existing' });
    const out = await s.service.fulfillPaidPurchase({
      purchase: purchase({ status: 'paid', paymentProviderPaymentId: 'pay_1' }),
      paymentId: 'pay_1',
      split,
      viewerEmail: 'parent@example.com',
    });
    expect(out.entitlementToken).toBe('tok_existing');
    expect(s.entitlementWriter.create).not.toHaveBeenCalled();
    expect(s.receiptService.sendPurchaseReceipt).not.toHaveBeenCalled();
  });

  it('keeps access when the receipt email fails', async () => {
    s.receiptService.sendPurchaseReceipt.mockRejectedValue(new Error('relay down'));
    const out = await s.service.fulfillPaidPurchase({
      purchase: purchase(),
      paymentId: 'pay_1',
      split,
      viewerEmail: 'parent@example.com',
    });
    expect(s.entitlementWriter.create).toHaveBeenCalledTimes(1);
    expect(out.entitlementToken).toBeDefined();
  });
});

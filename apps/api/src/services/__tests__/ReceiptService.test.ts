import { describe, expect, it, vi } from 'vitest';

import { ReceiptService } from '../ReceiptService';

function setup() {
  const emailProvider = { sendEmail: vi.fn().mockResolvedValue(undefined) };
  const service = new ReceiptService(emailProvider as never, 'https://fieldview.live');
  return { emailProvider, service };
}

const input = {
  to: 'parent@example.com',
  purchaseId: 'p-1',
  amountCents: 500,
  currency: 'USD',
  streamUrl: 'https://fieldview.live/direct/tchs/20261220-rival?access=tok',
};

describe('ReceiptService.sendPurchaseReceipt', () => {
  it('says which game was bought', async () => {
    const { emailProvider, service } = setup();
    await service.sendPurchaseReceipt({ ...input, itemTitle: 'TCHS vs Rival' });

    const sent = emailProvider.sendEmail.mock.calls[0]![0] as { text: string };
    expect(sent.text).toContain('For: TCHS vs Rival');
    expect(sent.text).toContain('Amount: $5.00');
    expect(sent.text).toContain(`Watch: ${input.streamUrl}`);
  });

  it('leaves the line out when the purchase has no title', async () => {
    const { emailProvider, service } = setup();
    await service.sendPurchaseReceipt(input);

    const sent = emailProvider.sendEmail.mock.calls[0]![0] as { text: string };
    expect(sent.text).not.toContain('For:');
  });
});

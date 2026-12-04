import { describe, expect, it, vi } from 'vitest';

import { dollarSaleExample, fetchPlatformFeeBps } from '../platform-fee';

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

describe('platform fee for page copy', () => {
  it('reads the live fee from the API', async () => {
    const fetchFn = vi.fn(() => ok({ platformFeeBps: 500 }));
    expect(await fetchPlatformFeeBps(fetchFn as unknown as typeof fetch)).toBe(500);
    expect(String((fetchFn.mock.calls[0] as unknown[])[0])).toMatch(/\/api\/public\/platform-fee$/);
  });

  it('falls back to 10% when the API is down or answers oddly', async () => {
    expect(await fetchPlatformFeeBps((() => Promise.reject(new Error('down'))) as unknown as typeof fetch)).toBe(1000);
    expect(await fetchPlatformFeeBps((() => ok({})) as unknown as typeof fetch)).toBe(1000);
    expect(
      await fetchPlatformFeeBps((() => Promise.resolve(new Response('no', { status: 500 }))) as unknown as typeof fetch),
    ).toBe(1000);
  });

  it('describes a $1 sale at a given fee', () => {
    expect(dollarSaleExample(500)).toEqual({ feeLabel: '5%', fee: '$0.05', stripe: '$0.33', coach: '$0.62' });
    expect(dollarSaleExample(1000)).toEqual({ feeLabel: '10%', fee: '$0.10', stripe: '$0.33', coach: '$0.57' });
  });
});

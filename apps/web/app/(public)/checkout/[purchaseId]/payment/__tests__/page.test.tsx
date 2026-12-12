import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
let search = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useParams: () => ({ purchaseId: 'purchase-1' }),
  useRouter: () => ({ push }),
  useSearchParams: () => search,
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: { getPurchaseStatus: vi.fn(), createPurchaseCheckoutSession: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

import { apiClient } from '@/lib/api-client';

import PaymentPage from '../page';

const originalLocation = window.location;
let assigned: string | null = null;

beforeEach(() => {
  assigned = null;
  push.mockReset();
  vi.mocked(apiClient.getPurchaseStatus).mockResolvedValue({ purchaseId: 'purchase-1', status: 'created' } as never);
  // jsdom can't navigate; record where the page sends the browser instead.
  const fakeLocation = {};
  Object.defineProperty(fakeLocation, 'href', {
    get: () => 'https://fieldview.live/checkout/purchase-1/payment?cancelled=1',
    set: (v: string) => {
      assigned = v;
    },
  });
  Object.defineProperty(window, 'location', { configurable: true, value: fakeLocation });
});

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

describe('PaymentPage after a parent backs out of Stripe', () => {
  it('says the payment was cancelled and "Try again" reopens checkout', async () => {
    search = new URLSearchParams('cancelled=1');
    render(<PaymentPage />);
    await act(async () => {});

    expect(screen.getByTestId('error-payment')).toHaveTextContent('Payment was cancelled');
    expect(apiClient.createPurchaseCheckoutSession).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('btn-retry-checkout'));

    // Not the same ?cancelled=1 page again (that loops on "cancelled").
    expect(assigned).toBe('https://fieldview.live/checkout/purchase-1/payment');
  });
});

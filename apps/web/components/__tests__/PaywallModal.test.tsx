import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import { PaywallModal } from '../PaywallModal';
import { apiRequest } from '@/lib/api-client';

vi.mock('@/lib/api-client', () => ({
  apiRequest: vi.fn(),
}));

describe('PaywallModal', () => {
  const defaultProps = {
    slug: 'test-stream',
    isOpen: true,
    onClose: vi.fn(),
    onSuccess: vi.fn(),
    priceInCents: 999,
  };

  it('shows payments unavailable message when paymentsReady is false', () => {
    render(
      <PaywallModal
        {...defaultProps}
        paymentsReady={false}
        paywallMessage="Premium access required"
      />,
    );

    expect(screen.getByTestId('error-payments-unavailable')).toHaveTextContent(
      'Payments not yet available for this stream',
    );
    expect(screen.getByTestId('paywall-custom-message')).toHaveTextContent('Premium access required');
    expect(screen.queryByTestId('btn-continue-to-payment')).not.toBeInTheDocument();
  });

  it('says a game ticket is for this game only', () => {
    render(<PaywallModal {...defaultProps} paywallScope="game" />);
    expect(screen.getByTestId('paywall-scope-note')).toHaveTextContent('This game only · $9.99');
  });

  it('keeps the usual wording for a team-wide ticket', () => {
    render(<PaywallModal {...defaultProps} paywallScope="team" />);
    expect(screen.queryByTestId('paywall-scope-note')).not.toBeInTheDocument();
  });

  it('shows continue button when paymentsReady is undefined', () => {
    render(<PaywallModal {...defaultProps} />);

    expect(screen.getByTestId('btn-continue-to-payment')).toBeInTheDocument();
    expect(screen.queryByTestId('error-payments-unavailable')).not.toBeInTheDocument();
  });

  it('lets a buyer email themselves the watch link', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ sent: true });
    render(<PaywallModal {...defaultProps} />);

    fireEvent.click(screen.getByTestId('btn-paywall-already-paid'));
    fireEvent.change(screen.getByTestId('input-access-link-email'), { target: { value: 'buyer@example.com' } });
    fireEvent.click(screen.getByTestId('btn-send-access-link'));

    await waitFor(() => expect(screen.getByTestId('access-link-sent')).toBeInTheDocument());
    expect(apiRequest).toHaveBeenCalledWith(
      '/api/direct/test-stream/access-link',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ email: 'buyer@example.com' }) }),
    );
  });

  function fillAndContinue() {
    fireEvent.change(screen.getByTestId('input-paywall-email'), { target: { value: 'buyer@example.com' } });
    fireEvent.change(screen.getByTestId('input-paywall-first-name'), { target: { value: 'Pat' } });
    fireEvent.change(screen.getByTestId('input-paywall-last-name'), { target: { value: 'Parent' } });
    fireEvent.click(screen.getByTestId('btn-continue-to-payment'));
  }

  // Paid on a laptop, opening the game on a phone: the server emails the link
  // instead of starting a second charge, and the parent is told so.
  it('tells a parent who already paid that the link was emailed, with no payment step', async () => {
    vi.mocked(apiRequest).mockImplementation(async (url: string) =>
      url.endsWith('/checkout') ? { alreadyPaid: true } : null,
    );
    render(<PaywallModal {...defaultProps} />);

    fillAndContinue();

    await waitFor(() => expect(screen.getByTestId('paywall-already-paid-sent')).toBeInTheDocument());
    expect(screen.getByTestId('paywall-already-paid-sent')).toHaveTextContent('buyer@example.com');
    expect(screen.getByTestId('paywall-already-paid-sent')).toHaveTextContent('not charged again');
    expect(screen.queryByTestId('form-paywall-payment')).not.toBeInTheDocument();
    expect(screen.queryByTestId('form-paywall-info')).not.toBeInTheDocument();
  });

  it('moves to the payment step for a parent who has not paid', async () => {
    vi.mocked(apiRequest).mockImplementation(async (url: string) =>
      url.endsWith('/checkout') ? { purchaseId: 'purchase-1', checkoutUrl: 'https://x' } : null,
    );
    render(<PaywallModal {...defaultProps} />);

    fillAndContinue();

    await waitFor(() => expect(screen.getByTestId('form-paywall-payment')).toBeInTheDocument());
    expect(screen.queryByTestId('paywall-already-paid-sent')).not.toBeInTheDocument();
  });

  describe('the season pass', () => {
    const seasonPass = { priceInCents: 5000, startsAt: null, endsAt: '2027-03-01T06:00:00.000Z', label: '2026–27 Soccer' };
    const checkoutBody = () => {
      const call = vi.mocked(apiRequest).mock.calls.find(([url]) => String(url).endsWith('/checkout'));
      return JSON.parse(String((call?.[1] as { body?: string })?.body)) as Record<string, unknown>;
    };

    it('offers this game or the whole season on a game paywall', () => {
      render(<PaywallModal {...defaultProps} paywallScope="game" seasonPass={seasonPass} />);

      expect(screen.getByTestId('choice-ticket')).toHaveTextContent('This game');
      expect(screen.getByTestId('choice-ticket')).toHaveTextContent('$9.99');
      expect(screen.getByTestId('choice-season')).toHaveTextContent('Whole season');
      expect(screen.getByTestId('choice-season')).toHaveTextContent('$50.00');
      expect(screen.getByTestId('paywall-season-credit-note')).toHaveTextContent('count toward');
    });

    it('buys a ticket for this game unless the season is picked', async () => {
      vi.mocked(apiRequest).mockResolvedValue({ purchaseId: 'p-1', checkoutUrl: 'https://x' });
      render(<PaywallModal {...defaultProps} paywallScope="game" seasonPass={seasonPass} />);

      fillAndContinue();

      await waitFor(() => expect(screen.getByTestId('form-paywall-payment')).toBeInTheDocument());
      expect(checkoutBody()).not.toHaveProperty('seasonPass');
    });

    it('buys the season pass when it is picked', async () => {
      vi.mocked(apiRequest).mockClear();
      vi.mocked(apiRequest).mockResolvedValue({ purchaseId: 'p-1', checkoutUrl: 'https://x' });
      render(<PaywallModal {...defaultProps} paywallScope="game" seasonPass={seasonPass} />);

      fireEvent.click(screen.getByTestId('input-choice-season'));
      fillAndContinue();

      await waitFor(() => expect(screen.getByTestId('form-paywall-payment')).toBeInTheDocument());
      expect(checkoutBody()).toMatchObject({ seasonPass: true });
    });

    it('sells only the pass from the team page card', async () => {
      vi.mocked(apiRequest).mockClear();
      vi.mocked(apiRequest).mockResolvedValue({ purchaseId: 'p-1', checkoutUrl: 'https://x' });
      render(<PaywallModal {...defaultProps} priceInCents={0} seasonPass={seasonPass} seasonOnly />);

      expect(screen.queryByTestId('choice-ticket')).not.toBeInTheDocument();
      expect(screen.getByTestId('paywall-season-note')).toHaveTextContent('$50.00');
      fillAndContinue();

      await waitFor(() => expect(screen.getByTestId('form-paywall-payment')).toBeInTheDocument());
      expect(checkoutBody()).toMatchObject({ seasonPass: true });
    });

    it('tells a parent who already has the pass', async () => {
      vi.mocked(apiRequest).mockImplementation(async (url: string) =>
        url.endsWith('/checkout') ? { alreadyPaid: true } : null,
      );
      render(<PaywallModal {...defaultProps} priceInCents={0} seasonPass={seasonPass} seasonOnly />);

      fillAndContinue();

      await waitFor(() => expect(screen.getByTestId('paywall-already-paid-sent')).toHaveTextContent('already have the season pass'));
    });
  });

  it('offers the watch-link email even when payments are unavailable', () => {
    render(<PaywallModal {...defaultProps} paymentsReady={false} />);
    expect(screen.getByTestId('btn-paywall-already-paid')).toBeInTheDocument();
  });

  it('links to Terms and Privacy on the viewer form', () => {
    render(<PaywallModal {...defaultProps} />);
    const links = screen.getByTestId('legal-links-paywall');
    expect(links.querySelector('[data-testid="link-terms"]')).toHaveAttribute('href', '/terms');
    expect(links.querySelector('[data-testid="link-privacy"]')).toHaveAttribute('href', '/privacy');
  });
});

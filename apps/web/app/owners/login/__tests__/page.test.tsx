/**
 * Coach sign-in page: a coach who forgot the password can get a reset link.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import OwnerLoginPage from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe('OwnerLoginPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('links to the password reset page', () => {
    render(<OwnerLoginPage />);

    expect(screen.getByTestId('link-forgot-password')).toHaveAttribute('href', '/forgot-password');
  });

  it('still links to registration', () => {
    render(<OwnerLoginPage />);

    expect(screen.getByTestId('link-register')).toHaveAttribute('href', '/owners/register');
  });

  it('emails a sign-in link using the email field', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ success: true, message: 'ok' }),
    });

    render(<OwnerLoginPage />);
    fireEvent.change(screen.getByTestId('input-email'), { target: { value: 'coach@example.com' } });
    fireEvent.click(screen.getByTestId('btn-request-magic-link'));

    await waitFor(() => expect(screen.getByTestId('notice-magic-link-sent')).toBeInTheDocument());
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/magic-link\/request$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'coach@example.com' }),
      })
    );
  });
});

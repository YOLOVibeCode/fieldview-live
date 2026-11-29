import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import OwnerRegisterPage from '../page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/lib/fingerprint', () => ({
  generateFingerprint: vi.fn(async () => 'f'.repeat(64)),
}));

describe('OwnerRegisterPage', () => {
  it('requires the Terms box and links to Terms and Privacy', async () => {
    const user = userEvent.setup();
    render(<OwnerRegisterPage />);

    expect(screen.getByTestId('checkbox-accept-terms')).not.toBeChecked();
    expect(screen.getByTestId('link-terms')).toHaveAttribute('href', '/terms');
    expect(screen.getByTestId('link-privacy')).toHaveAttribute('href', '/privacy');

    await user.type(screen.getByTestId('input-name'), 'Test Coach');
    await user.type(screen.getByTestId('input-email'), 'coach@example.com');
    await user.type(screen.getByTestId('input-password'), 'password123');
    await user.click(screen.getByTestId('btn-submit-register'));

    expect(screen.getByTestId('error-accept-terms')).toHaveTextContent(/agree/i);
  });
});

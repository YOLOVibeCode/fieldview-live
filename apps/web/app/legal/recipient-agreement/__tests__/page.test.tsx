import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import RecipientAgreementPage from '../page';

vi.mock('@/lib/platform-fee', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/platform-fee')>();
  return { ...real, fetchPlatformFeeBps: () => Promise.resolve(500) };
});

describe('Recipient Agreement', () => {
  it('states the live platform fee and a $1 example at that fee', async () => {
    render(await RecipientAgreementPage());
    expect(screen.getByText(/5% of each purchase price/)).toBeInTheDocument();
    expect(screen.getByText(/a \$1\.00 sale leaves about \$0\.62 to you after a \$0\.05 platform fee/)).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import SchoolsPage from '../page';

vi.mock('@/lib/platform-fee', () => ({ fetchPlatformFeeBps: () => Promise.resolve(500) }));

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('SchoolsPage', () => {
  it('walks a school through six steps to a free watch link', async () => {
    render(await SchoolsPage());

    expect(screen.getByTestId('page-schools')).toBeInTheDocument();
    expect(screen.getByTestId('card-schools')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /Record the game\. Hand parents one link/i
    );

    const steps = screen.getByTestId('list-schools-steps');
    expect(steps.tagName).toBe('OL');
    expect(screen.getByTestId('step-create-account')).toHaveTextContent(/create an account/i);
    expect(screen.getByTestId('step-team-page')).toHaveTextContent(/team page/i);
    expect(screen.getByTestId('step-connect-veo')).toHaveTextContent(/connect veo/i);
    expect(screen.getByTestId('step-add-game')).toHaveTextContent(/opponent/i);
    expect(screen.getByTestId('step-send-link')).toHaveTextContent(/game link/i);
    expect(screen.getByTestId('step-parents-watch')).toHaveTextContent(/free game needs no sign-up/i);
    expect(screen.getByTestId('link-schools-coaches')).toHaveAttribute('href', '/coaches');
  });

  it('sells paid games: how a school charges, who gets the money, and the live platform fee', async () => {
    render(await SchoolsPage());

    expect(screen.getByRole('heading', { name: /raise money with paid games/i })).toBeInTheDocument();
    expect(screen.getByTestId('text-paid-how')).toHaveTextContent(/connect payments/i);
    expect(screen.getByTestId('text-paid-how')).toHaveTextContent(/set a price/i);
    expect(screen.getByTestId('text-paid-split')).toHaveTextContent(/5% platform fee/);
    expect(screen.getByTestId('text-paid-split')).toHaveTextContent(/stripe/i);
    expect(screen.getByTestId('text-first-game-free')).toHaveTextContent(/first game free/i);

    const text = screen.getByTestId('page-schools').textContent ?? '';
    expect(text).not.toMatch(/legal review/i);
    expect(text).not.toMatch(/fundraising, later/i);

    expect(screen.getByTestId('link-schools-register')).toHaveAttribute('href', '/owners/register');
    expect(screen.getByTestId('link-schools-register')).toHaveTextContent(/start with a free game/i);
  });
});

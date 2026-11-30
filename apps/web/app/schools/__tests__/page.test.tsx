import { render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import SchoolsPage from '../page';

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('SchoolsPage', () => {
  it('walks a school through six steps to a free watch link', () => {
    render(<SchoolsPage />);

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
    expect(screen.getByTestId('step-parents-watch')).toHaveTextContent(/name and email/i);
  });

  it('starts with a free game and does not claim paid checkout is ready', () => {
    render(<SchoolsPage />);

    expect(screen.getByTestId('text-first-game-free')).toHaveTextContent(/first game should be free/i);
    expect(screen.getByTestId('text-paid-later')).toHaveTextContent(/legal review/i);
    expect(screen.getByTestId('page-schools').textContent).not.toMatch(/paid game is ready/i);
    expect(screen.getByTestId('page-schools').textContent).not.toMatch(/turn on paywall today/i);

    expect(screen.getByTestId('link-schools-register')).toHaveAttribute('href', '/owners/register');
    expect(screen.getByTestId('link-schools-register')).toHaveTextContent(/start with a free game/i);
  });
});

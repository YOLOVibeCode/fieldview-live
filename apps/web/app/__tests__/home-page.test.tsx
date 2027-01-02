/**
 * Home page must be fully public: carrier reviewers (Twilio toll-free
 * verification) read it without logging in, so it names the business and a
 * contact, and no popup covers it.
 */
import { render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import HomePage from '../page';

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('HomePage', () => {
  it('shows no coming-soon popup', () => {
    render(<HomePage />);

    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/launch date/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('names the business and a support contact', () => {
    render(<HomePage />);

    const about = screen.getByTestId('section-about-business');
    expect(about).toHaveTextContent('Noctusoft, Inc.');
    expect(about).toHaveTextContent('support@fieldview.live');
    expect(screen.getByTestId('link-about-support-email')).toHaveAttribute(
      'href',
      'mailto:support@fieldview.live'
    );
  });

  it('links to text messages, privacy and terms from the page body', () => {
    render(<HomePage />);

    expect(screen.getByTestId('link-about-sms')).toHaveAttribute('href', '/sms');
    expect(screen.getByTestId('link-about-privacy')).toHaveAttribute('href', '/privacy');
    expect(screen.getByTestId('link-about-terms')).toHaveAttribute('href', '/terms');
  });

  it('keeps owner login and get started', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /Record the game\. Hand parents one link/i
    );
    expect(screen.getByTestId('link-owner-login')).toHaveAttribute('href', '/owners/login');
    expect(screen.getByTestId('link-owner-register')).toHaveAttribute('href', '/owners/register');
  });

  it('links coaches to the practice runs, from the header and the page', () => {
    render(<HomePage />);

    expect(screen.getByTestId('link-public-coaches')).toHaveAttribute('href', '/coaches');
    expect(screen.getByTestId('link-for-coaches')).toHaveAttribute('href', '/coaches');
  });

  it('does not say a free game needs a sign-up', () => {
    render(<HomePage />);

    expect(screen.getByTestId('list-how-it-works')).toHaveTextContent(/free game needs no sign-up/i);
    expect(screen.getByTestId('list-how-it-works')).not.toHaveTextContent(/name and email/i);
  });

  it('links to the school fundraiser page', () => {
    render(<HomePage />);

    expect(screen.getByTestId('link-for-schools')).toHaveAttribute('href', '/schools');
  });

  it('names Stripe, not Square, as the payment processor', () => {
    render(<HomePage />);

    expect(screen.getByTestId('text-project-nature-security')).toHaveTextContent(/Stripe/);
    expect(screen.getByTestId('text-project-nature-security')).not.toHaveTextContent(/Square/);
  });

  it('explains how it works in text search engines can read', () => {
    render(<HomePage />);

    const how = screen.getByTestId('section-how-it-works');
    expect(how).toHaveTextContent(/live stream your team/i);
    expect(how).toHaveTextContent(/Veo/);
    expect(how).toHaveTextContent(/one link/i);
    expect(screen.getByTestId('text-home-free-or-paid')).toHaveTextContent(/Stripe/);
    expect(screen.getByTestId('text-home-free-or-paid')).not.toHaveTextContent(/Square/);
    expect(screen.getByTestId('link-home-guide')).toHaveAttribute('href', '/guides/how-to-live-stream-youth-sports');
  });

  it('carries the app structured data', () => {
    const { container } = render(<HomePage />);

    const ld = container.querySelector('script[type="application/ld+json"]');
    expect(ld).not.toBeNull();
    expect(JSON.parse(ld?.textContent ?? '{}')).toMatchObject({ '@type': 'SoftwareApplication', name: 'FieldView.Live' });
  });
});

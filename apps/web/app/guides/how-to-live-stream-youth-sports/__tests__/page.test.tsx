import { render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import LiveStreamGuidePage, { metadata } from '../page';

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('live stream guide', () => {
  it('has its own title, description and canonical', () => {
    expect(metadata.title).toBe('How to Live Stream a Youth Sports Game');
    expect(metadata.alternates?.canonical).toBe('/guides/how-to-live-stream-youth-sports');
    expect(String(metadata.description).length).toBeLessThanOrEqual(155);
  });

  it('walks through the same six steps as the product, and signs up', () => {
    const { container } = render(<LiveStreamGuidePage />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('How to Live Stream a Youth Sports Game');
    expect(screen.getByTestId('list-guide-steps').querySelectorAll('li')).toHaveLength(6);
    expect(screen.getByTestId('link-guide-register')).toHaveAttribute('href', '/owners/register');
    const ld = container.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(ld?.textContent ?? '{}')).toMatchObject({ '@type': 'Article' });
  });

  it('claims no rival comparisons or prices', () => {
    render(<LiveStreamGuidePage />);
    const text = screen.getByTestId('page-guide-live-stream').textContent ?? '';
    expect(text).not.toMatch(/GameChanger|Hudl|\$\d/i);
  });
});

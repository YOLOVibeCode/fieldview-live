/**
 * The visitor counter tag renders on public marketing pages only.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const pathname = vi.hoisted(() => ({ current: '/' }));

vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));
// next/script injects into <head> after hydration; render it as a plain <script>.
vi.mock('next/script', () => ({
  default: (props: Record<string, unknown>) => <script {...props} />,
}));

import { VisitorCounter } from '../VisitorCounter';

describe('VisitorCounter', () => {
  beforeEach(() => {
    pathname.current = '/';
  });

  it('loads the counter on the home page with the FieldView site id and production domains', () => {
    render(<VisitorCounter />);
    const tag = screen.getByTestId('script-visitor-counter');
    expect(tag.tagName).toBe('SCRIPT');
    expect(tag).toHaveAttribute('src', 'https://pulse.noctusoft.com/p');
    expect(tag).toHaveAttribute('data-website-id', '81844b34-3ac3-4571-a89c-b436e835c016');
    expect(tag).toHaveAttribute('data-domains', 'fieldview.live,www.fieldview.live');
    expect(tag).toHaveAttribute('data-before-send', 'fieldviewCounterBeforeSend');
    expect(tag).toHaveAttribute('strategy', 'afterInteractive');
  });

  it('registers the before-send filter on window', () => {
    const fn = (window as unknown as Record<string, unknown>).fieldviewCounterBeforeSend;
    expect(typeof fn).toBe('function');
  });

  it.each(['/schools', '/guides/how-to-live-stream-youth-sports', '/owners/register'])('loads on %s', (p) => {
    pathname.current = p;
    render(<VisitorCounter />);
    expect(screen.getByTestId('script-visitor-counter')).toBeInTheDocument();
  });

  it.each(['/watch/abc123', '/acme/u12-boys', '/direct/acme-u12', '/game/42', '/owners/dashboard', '/superadmin'])(
    'is absent on %s',
    (p) => {
      pathname.current = p;
      render(<VisitorCounter />);
      expect(screen.queryByTestId('script-visitor-counter')).toBeNull();
    },
  );
});

import { render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { WALKTHROUGHS } from '@/lib/walkthroughs';
import { RESCUE_ROWS } from '@/lib/walkthroughs/rescue';

import DemoPage, { generateMetadata, generateStaticParams } from '../[demo]/page';
import CoachesPage from '../page';

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

describe('CoachesPage', () => {
  it('offers every practice run', () => {
    render(<CoachesPage />);
    for (const { slug, choice } of WALKTHROUGHS) {
      const link = screen.getByTestId(`link-walkthrough-${slug}`);
      expect(link).toHaveAttribute('href', `/coaches/${slug}`);
      expect(link).toHaveTextContent(choice);
    }
  });

  it('lists what can go wrong, each with a fix', () => {
    render(<CoachesPage />);
    for (const { id, see, fix } of RESCUE_ROWS) {
      const row = within(screen.getByTestId(`row-rescue-${id}`));
      expect(row.getByText(see)).toBeInTheDocument();
      expect(row.getByText(fix)).toBeInTheDocument();
    }
  });

  it('says texting is not on for everyone, and what to use instead', () => {
    render(<CoachesPage />);
    expect(screen.getByTestId('text-texting-availability')).toHaveTextContent(/not on for every account/i);
    expect(screen.getByTestId('text-texting-availability')).toHaveTextContent(/Find live stream/);
  });
});

describe('DemoPage', () => {
  it.each(WALKTHROUGHS.map((walkthrough) => [walkthrough.slug, walkthrough] as const))('shows %s', (slug, walkthrough) => {
    render(<DemoPage params={{ demo: slug }} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(walkthrough.title);
    expect(screen.getByTestId('text-walkthrough-moment')).toHaveTextContent(walkthrough.moment);
    expect(screen.getByTestId('walkthrough-player')).toBeInTheDocument();
    expect(within(screen.getByTestId('list-walkthrough-steps')).getAllByRole('listitem')).toHaveLength(
      walkthrough.written.length
    );
    expect(screen.getByTestId('link-do-it')).toHaveAttribute('href', walkthrough.doIt.href);
    expect(screen.getByTestId('text-texting-availability')).toHaveTextContent(/not on for every account/i);
  });

  it('gives each demo its own title and address', () => {
    expect(generateMetadata({ params: { demo: 'one-game-night' } })).toMatchObject({
      title: 'Go live on a one-game night',
      alternates: { canonical: '/coaches/one-game-night' },
    });
  });

  it('is not found for a name that is not a demo', () => {
    expect(generateStaticParams()).toEqual(WALKTHROUGHS.map(({ slug }) => ({ demo: slug })));
    expect(() => render(<DemoPage params={{ demo: 'nope' }} />)).toThrow('NOT_FOUND');
  });
});

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { NOINDEX_METADATA } from '../../lib/seo';

// Watch-link pages (/watch): a team's or a kid's game. Never in search, on any host.
export const metadata: Metadata = { ...NOINDEX_METADATA };

export default function WatchLinkLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { NOINDEX_METADATA } from '../../lib/seo';

// Team watch pages (/direct): a team's or a kid's game. Never in search, on any host.
export const metadata: Metadata = { ...NOINDEX_METADATA };

export default function DirectWatchLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

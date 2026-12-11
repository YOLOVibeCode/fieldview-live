import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { NOINDEX_METADATA } from '../../../lib/seo';

// Org/team stream pages (/<org>/<team>): a team's or a kid's game. Never in search, on any host.
export const metadata: Metadata = { ...NOINDEX_METADATA };

export default function OrgTeamLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

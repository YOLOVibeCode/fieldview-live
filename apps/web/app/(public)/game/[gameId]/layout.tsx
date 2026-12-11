import type { Metadata } from 'next';

import { NOINDEX_METADATA } from '../../../../lib/seo';

// Game pages: a team's or a kid's game. Never in search, on any host.
export const metadata: Metadata = { ...NOINDEX_METADATA };

export default function CheckoutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

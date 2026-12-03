import type { AdminPurchaseListItem } from '@/lib/api-client';

/** What a purchase was for, for the admin list. Paid games (DirectStream) have no game. */
export function purchaseItemLabel(
  p: Pick<AdminPurchaseListItem, 'game'> & Partial<Pick<AdminPurchaseListItem, 'directStream' | 'channel' | 'event'>>,
): string {
  return p.game?.title ?? p.directStream?.title ?? p.channel?.displayName ?? p.event?.canonicalPath ?? '—';
}

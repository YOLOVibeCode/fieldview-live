import type { AdminPurchaseListItem } from '@/lib/api-client';

/**
 * What a purchase was for, for the admin list. Team page purchases have no game:
 * a one-game ticket names its game, a team-wide ticket its team page.
 */
export function purchaseItemLabel(
  p: Pick<AdminPurchaseListItem, 'game'> &
    Partial<Pick<AdminPurchaseListItem, 'directStream' | 'directStreamEvent' | 'channel' | 'event'>>,
): string {
  return (
    p.game?.title ??
    p.directStreamEvent?.title ??
    p.directStream?.title ??
    p.channel?.displayName ??
    p.event?.canonicalPath ??
    '—'
  );
}

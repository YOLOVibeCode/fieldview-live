import type { AdminPurchaseListItem } from '@/lib/api-client';

/**
 * What a purchase was for, for the admin list. Team page purchases have no game:
 * a one-game ticket names its game, a team-wide ticket its team page, a season pass says so.
 */
export function purchaseItemLabel(
  p: Pick<AdminPurchaseListItem, 'game'> &
    Partial<Pick<AdminPurchaseListItem, 'directStream' | 'directStreamEvent' | 'seasonPass' | 'channel' | 'event'>>,
): string {
  if (p.seasonPass && p.directStream) return `${p.directStream.title} · season pass`;
  return (
    p.game?.title ??
    p.directStreamEvent?.title ??
    p.directStream?.title ??
    p.channel?.displayName ??
    p.event?.canonicalPath ??
    '—'
  );
}

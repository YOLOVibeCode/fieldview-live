/**
 * Builds the watch link included on purchase receipt emails.
 */

import { loadDirectPurchaseItem } from './purchase-item';

type ReceiptPurchase = {
  directStreamId?: string | null;
  directStreamEventId?: string | null;
  seasonPass?: boolean | null;
  gameId?: string | null;
};

/**
 * The watch link for a purchase and what it was for. A one-game ticket opens that
 * game's page, so the page saves the ticket for that game.
 */
export async function buildReceiptLink(
  purchase: ReceiptPurchase,
  entitlementToken: string,
): Promise<{ url: string; title?: string }> {
  const item = await loadDirectPurchaseItem(purchase);
  if (item) {
    return { url: directStreamWatchUrl(item.pageKey, entitlementToken), title: item.title };
  }
  const appUrl = (process.env.APP_URL || 'https://fieldview.live').replace(/\/$/, '');
  return { url: `${appUrl}/stream/${entitlementToken}` };
}

export async function buildReceiptStreamUrl(purchase: ReceiptPurchase, entitlementToken: string): Promise<string> {
  return (await buildReceiptLink(purchase, entitlementToken)).url;
}

/**
 * Watch link for a direct stream (or `parent/event`) that carries the buyer's
 * entitlement token. The page saves the token and strips it from the URL.
 */
export function directStreamWatchUrl(slugKey: string, entitlementToken: string): string {
  const appUrl = (process.env.APP_URL || 'https://fieldview.live').replace(/\/$/, '');
  return `${appUrl}/direct/${slugKey}?access=${encodeURIComponent(entitlementToken)}`;
}

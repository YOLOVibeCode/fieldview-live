/**
 * FieldView's current platform fee, for page copy (schools, terms, the coach
 * agreement). The super admin sets it; the API serves it at /api/public/platform-fee.
 */

import { PLATFORM_FEE_BPS, platformFeePercentLabel, split } from '@fieldview/data-model';

const REVALIDATE_SECONDS = 300;

function apiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4301';
}

/** The platform fee in basis points; 10% if the API can't be reached. */
export async function fetchPlatformFeeBps(fetchFn: typeof fetch = fetch): Promise<number> {
  try {
    const res = await fetchFn(`${apiUrl()}/api/public/platform-fee`, {
      next: { revalidate: REVALIDATE_SECONDS },
    } as RequestInit);
    if (!res.ok) return PLATFORM_FEE_BPS;
    const body = (await res.json()) as { platformFeeBps?: unknown };
    return typeof body.platformFeeBps === 'number' ? body.platformFeeBps : PLATFORM_FEE_BPS;
  } catch {
    return PLATFORM_FEE_BPS;
  }
}

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** What a $1.00 sale leaves the coach at this fee, with Stripe's estimated 2.9% + 30¢. */
export function dollarSaleExample(feeBps: number) {
  const parts = split({ chargedCents: 100, feeBps });
  return {
    feeLabel: platformFeePercentLabel(feeBps),
    fee: money(parts.platformFeeCents),
    stripe: money(parts.processingCents),
    coach: money(parts.coachNetCents),
  };
}

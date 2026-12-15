/**
 * Purchase Repository Interfaces (ISP)
 * 
 * Segregated interfaces for Purchase CRUD operations.
 */

import type { Purchase } from '@prisma/client';

export interface CreatePurchaseData {
  gameId?: string | null;
  channelId?: string | null;
  eventId?: string | null;
  directStreamId?: string | null;  // 🆕 For DirectStream paywall purchases
  /** The game this ticket is for; null = the whole team page. */
  directStreamEventId?: string | null;
  /** A season pass: opens every game of the team page until the season ends. */
  seasonPass?: boolean;
  /** Game tickets already bought, taken off a season pass's price. */
  seasonCreditCents?: number;
  viewerId: string;
  amountCents: number;
  currency?: string;
  platformFeeCents: number;
  /** The FieldView fee rate this purchase is charged at (basis points). */
  platformFeeBps?: number | null;
  processorFeeCents: number;
  ownerNetCents: number;
  status: string;
  paymentProviderPaymentId?: string;
  paymentProviderCustomerId?: string;
  recipientOwnerAccountId?: string | null;
  recipientType?: 'personal' | 'organization' | null;
  recipientOrganizationId?: string | null;
  couponCodeId?: string | null;
  discountCents?: number;
}

export interface UpdatePurchaseData {
  status?: string;
  paymentProviderPaymentId?: string;
  paymentProviderCustomerId?: string;
  platformFeeCents?: number;
  processorFeeCents?: number;
  ownerNetCents?: number;
  paidAt?: Date | null;
  failedAt?: Date | null;
  refundedAt?: Date | null;
}

/**
 * Reader Interface (ISP)
 */
export interface IPurchaseReader {
  getById(id: string): Promise<Purchase | null>;
  getByPaymentProviderId(paymentProviderPaymentId: string): Promise<Purchase | null>;
  listByGameId(gameId: string): Promise<Purchase[]>;
  listByViewerId(viewerId: string): Promise<Purchase[]>;
}

/**
 * Writer Interface (ISP)
 */
export interface IPurchaseWriter {
  create(data: CreatePurchaseData): Promise<Purchase>;
  update(id: string, data: UpdatePurchaseData): Promise<Purchase>;
}

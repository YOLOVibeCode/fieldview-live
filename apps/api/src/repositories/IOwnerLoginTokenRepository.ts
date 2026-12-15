/**
 * Owner magic-link token repository (ISP).
 */

export interface OwnerLoginTokenData {
  id: string;
  tokenHash: string;
  ownerUserId: string;
  email: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface CreateOwnerLoginTokenInput {
  tokenHash: string;
  ownerUserId: string;
  email: string;
  expiresAt: Date;
  ipAddress?: string;
  userAgent?: string;
}

export interface IOwnerLoginTokenReader {
  countRecentByEmail(email: string, sinceDate: Date): Promise<number>;
}

export interface IOwnerLoginTokenWriter {
  create(input: CreateOwnerLoginTokenInput): Promise<OwnerLoginTokenData>;
  /** Marks the unused, unexpired token used. Returns the row, or null if none matched. */
  consumeIfValid(tokenHash: string): Promise<OwnerLoginTokenData | null>;
}

export interface IOwnerLoginTokenRepository
  extends IOwnerLoginTokenReader,
    IOwnerLoginTokenWriter {}

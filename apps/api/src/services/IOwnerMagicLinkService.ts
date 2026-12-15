import type { OwnerAccount } from '@prisma/client';

import type { AuthToken } from './IOwnerAuthService';

export interface MagicLinkRequestInput {
  email: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface MagicLinkRequestResult {
  success: true;
  message: string;
}

export interface IMagicLinkRequester {
  request(input: MagicLinkRequestInput): Promise<MagicLinkRequestResult>;
}

export interface IMagicLinkConsumer {
  consume(token: string): Promise<{ account: OwnerAccount; token: AuthToken }>;
}

export interface IOwnerMagicLinkService extends IMagicLinkRequester, IMagicLinkConsumer {}

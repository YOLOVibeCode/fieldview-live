import crypto from 'crypto';

import type { OwnerAccount, PrismaClient } from '@prisma/client';
import {
  MAGIC_LINK_EXPIRY_MINUTES,
  MAGIC_LINK_GENERIC_MESSAGE,
  MAGIC_LINK_MAX_PER_EMAIL_PER_HOUR,
} from '@fieldview/data-model';

import { authEmailService } from '../lib/authEmailService';
import { UnauthorizedError } from '../lib/errors';
import { generateToken } from '../lib/jwt';
import { logger } from '../lib/logger';
import type { IOwnerLoginTokenRepository } from '../repositories/IOwnerLoginTokenRepository';

import type { AuthToken } from './IOwnerAuthService';
import type {
  IOwnerMagicLinkService,
  MagicLinkRequestInput,
  MagicLinkRequestResult,
} from './IOwnerMagicLinkService';

const INVALID_LINK = 'This sign-in link is invalid or has expired.';

export class OwnerMagicLinkService implements IOwnerMagicLinkService {
  constructor(
    private tokens: IOwnerLoginTokenRepository,
    private prisma: PrismaClient
  ) {}

  async request(input: MagicLinkRequestInput): Promise<MagicLinkRequestResult> {
    const email = input.email.toLowerCase().trim();
    const generic: MagicLinkRequestResult = { success: true, message: MAGIC_LINK_GENERIC_MESSAGE };

    try {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const recentCount = await this.tokens.countRecentByEmail(email, oneHourAgo);
      if (recentCount >= MAGIC_LINK_MAX_PER_EMAIL_PER_HOUR) {
        logger.warn('Magic-link limit reached; no email sent');
        return generic;
      }

      const user = await this.prisma.ownerUser.findUnique({
        where: { email },
        include: { ownerAccount: true },
      });
      if (!user || user.status !== 'active' || user.ownerAccount.status !== 'active') {
        return generic;
      }

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + MAGIC_LINK_EXPIRY_MINUTES * 60 * 1000);

      await this.tokens.create({
        tokenHash,
        ownerUserId: user.id,
        email,
        expiresAt,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      });

      try {
        await authEmailService.sendOwnerSignInLinkEmail({ to: email, token: rawToken });
      } catch (emailError) {
        logger.error({ error: emailError }, 'Failed to send owner sign-in link email');
      }
    } catch (error) {
      logger.error({ error }, 'Error requesting owner magic link');
    }

    return generic;
  }

  async consume(token: string): Promise<{ account: OwnerAccount; token: AuthToken }> {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const row = await this.tokens.consumeIfValid(tokenHash);
    if (!row) {
      throw new UnauthorizedError(INVALID_LINK);
    }

    const user = await this.prisma.ownerUser.findUnique({
      where: { id: row.ownerUserId },
      include: { ownerAccount: true },
    });
    if (!user || user.status !== 'active' || user.ownerAccount.status !== 'active') {
      throw new UnauthorizedError(INVALID_LINK);
    }

    await this.prisma.ownerUser.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const jwt = generateToken({
      ownerAccountId: user.ownerAccountId,
      email: user.email,
    });
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    return {
      account: user.ownerAccount,
      token: { token: jwt, expiresAt },
    };
  }
}

import type { PrismaClient } from '@prisma/client';

import type {
  CreateOwnerLoginTokenInput,
  IOwnerLoginTokenRepository,
  OwnerLoginTokenData,
} from '../IOwnerLoginTokenRepository';

export class OwnerLoginTokenRepository implements IOwnerLoginTokenRepository {
  constructor(private prisma: PrismaClient) {}

  async countRecentByEmail(email: string, sinceDate: Date): Promise<number> {
    return this.prisma.ownerLoginToken.count({
      where: { email, createdAt: { gte: sinceDate } },
    });
  }

  async create(input: CreateOwnerLoginTokenInput): Promise<OwnerLoginTokenData> {
    return this.prisma.ownerLoginToken.create({
      data: {
        tokenHash: input.tokenHash,
        ownerUserId: input.ownerUserId,
        email: input.email,
        expiresAt: input.expiresAt,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
    });
  }

  async consumeIfValid(tokenHash: string): Promise<OwnerLoginTokenData | null> {
    const now = new Date();
    const result = await this.prisma.ownerLoginToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (result.count !== 1) return null;
    return this.prisma.ownerLoginToken.findUnique({ where: { tokenHash } });
  }
}

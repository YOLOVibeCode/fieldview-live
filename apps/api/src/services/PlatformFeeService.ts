/**
 * FieldView's platform fee: a super-admin setting (PlatformConfig) with an
 * optional per-coach override (OwnerAccount.platformFeeBpsOverride).
 *
 * The rate is sent to the relay with each checkout, so Stripe takes exactly
 * this fee. The relay caps it at the product's ceiling (MAX_PLATFORM_FEE_BPS).
 */

import { PLATFORM_FEE_BPS, zPlatformFeeBps } from '@fieldview/data-model';
import type { PrismaClient } from '@prisma/client';

import { BadRequestError } from '../lib/errors';
import { prisma } from '../lib/prisma';

const CONFIG_ID = 'default';

export interface PlatformFeeConfigView {
  platformFeeBps: number;
  updatedAt: Date | null;
}

export interface IPlatformFeeReader {
  getDefaultFeeBps(): Promise<number>;
  getConfig(): Promise<PlatformFeeConfigView>;
  /** The coach's override, else the platform setting. */
  feeBpsForOwner(ownerAccountId: string | null | undefined): Promise<number>;
}

export interface IPlatformFeeWriter {
  setDefaultFeeBps(feeBps: number, adminAccountId: string): Promise<PlatformFeeConfigView>;
  /** null clears the override, so the coach pays the platform setting. */
  setOwnerOverride(ownerAccountId: string, feeBps: number | null): Promise<void>;
}

type FeeDb = Pick<PrismaClient, 'platformConfig' | 'ownerAccount'>;

function checkedBps(feeBps: number): number {
  const parsed = zPlatformFeeBps().safeParse(feeBps);
  if (!parsed.success) {
    throw new BadRequestError('Platform fee must be whole basis points from 0 to 3000 (0% to 30%).');
  }
  return parsed.data;
}

export class PlatformFeeService implements IPlatformFeeReader, IPlatformFeeWriter {
  constructor(private readonly db: FeeDb = prisma) {}

  async getConfig(): Promise<PlatformFeeConfigView> {
    const row = await this.db.platformConfig.findUnique({ where: { id: CONFIG_ID } });
    return { platformFeeBps: row?.platformFeeBps ?? PLATFORM_FEE_BPS, updatedAt: row?.updatedAt ?? null };
  }

  async getDefaultFeeBps(): Promise<number> {
    return (await this.getConfig()).platformFeeBps;
  }

  async feeBpsForOwner(ownerAccountId: string | null | undefined): Promise<number> {
    if (ownerAccountId) {
      const owner = await this.db.ownerAccount.findUnique({
        where: { id: ownerAccountId },
        select: { platformFeeBpsOverride: true },
      });
      if (owner?.platformFeeBpsOverride != null) return owner.platformFeeBpsOverride;
    }
    return this.getDefaultFeeBps();
  }

  async setDefaultFeeBps(feeBps: number, adminAccountId: string): Promise<PlatformFeeConfigView> {
    const platformFeeBps = checkedBps(feeBps);
    const row = await this.db.platformConfig.upsert({
      where: { id: CONFIG_ID },
      create: { id: CONFIG_ID, platformFeeBps, updatedByAdminId: adminAccountId },
      update: { platformFeeBps, updatedByAdminId: adminAccountId },
    });
    return { platformFeeBps: row.platformFeeBps, updatedAt: row.updatedAt };
  }

  async setOwnerOverride(ownerAccountId: string, feeBps: number | null): Promise<void> {
    const platformFeeBpsOverride = feeBps === null ? null : checkedBps(feeBps);
    await this.db.ownerAccount.update({ where: { id: ownerAccountId }, data: { platformFeeBpsOverride } });
  }
}

export const platformFees = new PlatformFeeService();

/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/unbound-method -- async fakes stand in for Prisma */
import { describe, expect, it, vi } from 'vitest';

import { PlatformFeeService } from '../PlatformFeeService';

function fakeDb(state: { configBps?: number | null; overrides?: Record<string, number | null> } = {}) {
  let configBps = state.configBps ?? null;
  const overrides = { ...(state.overrides ?? {}) };
  return {
    db: {
      platformConfig: {
        findUnique: vi.fn(async () => (configBps === null ? null : { id: 'default', platformFeeBps: configBps, updatedAt: new Date(0) })),
        upsert: vi.fn(async ({ create }: { create: { platformFeeBps: number } }) => {
          configBps = create.platformFeeBps;
          return { id: 'default', platformFeeBps: configBps, updatedAt: new Date(0) };
        }),
      },
      ownerAccount: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id in overrides ? { id: where.id, platformFeeBpsOverride: overrides[where.id] } : null,
        ),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: { platformFeeBpsOverride: number | null } }) => {
          overrides[where.id] = data.platformFeeBpsOverride;
          return { id: where.id, platformFeeBpsOverride: data.platformFeeBpsOverride };
        }),
      },
    },
  };
}

describe('PlatformFeeService', () => {
  it('uses 10% until a super admin sets the fee', async () => {
    const { db } = fakeDb();
    expect(await new PlatformFeeService(db as never).getDefaultFeeBps()).toBe(1000);
  });

  it('uses the platform setting once set', async () => {
    const { db } = fakeDb({ configBps: 500 });
    expect(await new PlatformFeeService(db as never).getDefaultFeeBps()).toBe(500);
  });

  it("uses a coach's override over the platform setting, including 0%", async () => {
    const { db } = fakeDb({ configBps: 500, overrides: { 'coach-a': 0, 'coach-b': 1500, 'coach-c': null } });
    const fees = new PlatformFeeService(db as never);
    expect(await fees.feeBpsForOwner('coach-a')).toBe(0);
    expect(await fees.feeBpsForOwner('coach-b')).toBe(1500);
    expect(await fees.feeBpsForOwner('coach-c')).toBe(500);
    expect(await fees.feeBpsForOwner(null)).toBe(500);
  });

  it('saves the platform fee and who changed it', async () => {
    const { db } = fakeDb();
    const fees = new PlatformFeeService(db as never);
    await fees.setDefaultFeeBps(500, 'admin-1');
    expect(db.platformConfig.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'default' },
        create: expect.objectContaining({ platformFeeBps: 500, updatedByAdminId: 'admin-1' }),
        update: expect.objectContaining({ platformFeeBps: 500, updatedByAdminId: 'admin-1' }),
      }),
    );
    expect(await fees.getDefaultFeeBps()).toBe(500);
  });

  it('refuses a fee above the 30% ceiling or not in whole basis points', async () => {
    const { db } = fakeDb();
    const fees = new PlatformFeeService(db as never);
    await expect(fees.setDefaultFeeBps(3001, 'admin-1')).rejects.toThrow();
    await expect(fees.setDefaultFeeBps(2.5, 'admin-1')).rejects.toThrow();
    await expect(fees.setOwnerOverride('coach-a', -1)).rejects.toThrow();
  });

  it('sets and clears a coach override', async () => {
    const { db } = fakeDb({ configBps: 500, overrides: { 'coach-a': null } });
    const fees = new PlatformFeeService(db as never);
    await fees.setOwnerOverride('coach-a', 250);
    expect(await fees.feeBpsForOwner('coach-a')).toBe(250);
    await fees.setOwnerOverride('coach-a', null);
    expect(await fees.feeBpsForOwner('coach-a')).toBe(500);
  });
});

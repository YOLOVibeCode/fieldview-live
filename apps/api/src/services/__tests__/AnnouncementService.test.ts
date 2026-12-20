/* eslint-disable @typescript-eslint/require-await -- async fakes stand in for Prisma */
import type { PlatformAnnouncement, PrismaClient } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AnnouncementService } from '../AnnouncementService';

type Where = { endedAt?: null; OR?: Array<{ expiresAt: null | { gt: Date } }> };

/** The announcements table, in memory. */
function fakeDb() {
  const rows: PlatformAnnouncement[] = [];
  const platformAnnouncement = {
    findMany: vi.fn(async (args: { where?: Where; take?: number; select?: unknown }) => {
      let out = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      if (args.where) {
        const gt = args.where.OR?.map((c) => c.expiresAt).find((e): e is { gt: Date } => e !== null)?.gt;
        out = out.filter((r) => r.endedAt === null && (r.expiresAt === null || (gt ? r.expiresAt > gt : false)));
      }
      return out.slice(0, args.take ?? out.length);
    }),
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) => rows.find((r) => r.id === where.id) ?? null),
    create: vi.fn(async ({ data }: { data: Partial<PlatformAnnouncement> }) => {
      const row = {
        id: `a-${rows.length + 1}`,
        message: data.message as string,
        createdByAdminId: data.createdByAdminId ?? null,
        createdAt: clock.now(),
        expiresAt: data.expiresAt ?? null,
        endedAt: null,
      } as PlatformAnnouncement;
      rows.push(row);
      return row;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<PlatformAnnouncement> }) => {
      const row = rows.find((r) => r.id === where.id) as PlatformAnnouncement;
      Object.assign(row, data);
      return row;
    }),
  };
  return { rows, platformAnnouncement };
}

const clock = {
  at: new Date('2026-12-16T18:00:00Z').getTime(),
  now: () => new Date(clock.at),
  advance: (ms: number) => {
    clock.at += ms;
  },
};
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

let db: ReturnType<typeof fakeDb>;
let service: AnnouncementService;

beforeEach(() => {
  clock.at = new Date('2026-12-16T18:00:00Z').getTime();
  db = fakeDb();
  service = new AnnouncementService(db as unknown as Pick<PrismaClient, 'platformAnnouncement'>, clock.now);
});

describe('announcements', () => {
  it('shows a new announcement straight away', async () => {
    expect(await service.listActive()).toEqual([]);
    const made = await service.create({ message: '  Season passes are here.  ', hours: 24, adminAccountId: 'admin-1' });
    expect(made).toMatchObject({ message: 'Season passes are here.', status: 'active' });
    expect(made.expiresAt?.toISOString()).toBe('2026-12-17T18:00:00.000Z');
    expect(db.rows[0]?.createdByAdminId).toBe('admin-1');

    // The remembered (empty) list must not hide it.
    expect((await service.listActive()).map((a) => a.message)).toEqual(['Season passes are here.']);
  });

  it('keeps one with no end until it is ended', async () => {
    const made = await service.create({ message: 'Welcome to FieldView.', hours: null, adminAccountId: 'admin-1' });
    expect(made.expiresAt).toBeNull();
    clock.advance(90 * 24 * HOUR);
    expect(await service.listActive()).toHaveLength(1);

    const ended = await service.end(made.id);
    expect(ended.status).toBe('ended');
    expect(await service.listActive()).toEqual([]);
  });

  it('stops showing one when its time runs out, even from the remembered list', async () => {
    await service.create({ message: 'Maintenance at 9.', hours: 1, adminAccountId: 'admin-1' });
    clock.advance(HOUR - 5_000);
    expect(await service.listActive()).toHaveLength(1); // now remembered
    clock.advance(6_000); // run out inside the remembered window
    expect(await service.listActive()).toEqual([]);
    expect(db.platformAnnouncement.findMany).toHaveBeenCalledTimes(1);
  });

  it('asks the database at most once every 15 seconds', async () => {
    await service.create({ message: 'Hello', hours: null, adminAccountId: 'admin-1' });
    await service.listActive();
    await service.listActive();
    clock.advance(14_000);
    await service.listActive();
    expect(db.platformAnnouncement.findMany).toHaveBeenCalledTimes(1);
    clock.advance(2_000);
    await service.listActive();
    expect(db.platformAnnouncement.findMany).toHaveBeenCalledTimes(2);
  });

  it('shows the newest first, and no more than five', async () => {
    for (let i = 1; i <= 7; i += 1) {
      await service.create({ message: `News ${i}`, hours: null, adminAccountId: 'admin-1' });
      clock.advance(MINUTE);
    }
    const active = await service.listActive();
    expect(active.map((a) => a.message)).toEqual(['News 7', 'News 6', 'News 5', 'News 4', 'News 3']);
  });

  it('lists every announcement with its state for the super admin', async () => {
    const first = await service.create({ message: 'Ended one', hours: null, adminAccountId: 'admin-1' });
    clock.advance(MINUTE);
    await service.create({ message: 'Short one', hours: 1, adminAccountId: 'admin-1' });
    clock.advance(MINUTE);
    await service.create({ message: 'Live one', hours: null, adminAccountId: 'admin-1' });
    await service.end(first.id);
    clock.advance(2 * HOUR);

    const list = await service.listRecent();
    expect(list.map((a) => [a.message, a.status])).toEqual([
      ['Live one', 'active'],
      ['Short one', 'expired'],
      ['Ended one', 'ended'],
    ]);
  });

  it('leaves an announcement that is already over as it is', async () => {
    const made = await service.create({ message: 'Short one', hours: 1, adminAccountId: 'admin-1' });
    clock.advance(2 * HOUR);
    const result = await service.end(made.id);
    expect(result.status).toBe('expired');
    expect(db.platformAnnouncement.update).not.toHaveBeenCalled();
  });

  it('answers not found for an unknown announcement', async () => {
    await expect(service.end('nope')).rejects.toMatchObject({ statusCode: 404 });
  });
});

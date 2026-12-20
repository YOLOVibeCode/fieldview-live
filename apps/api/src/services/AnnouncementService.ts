/**
 * Announcements from FieldView: a super admin writes one, and every team and game
 * page shows it (a banner, and a row at the top of the chat) until it runs out or
 * the super admin ends it.
 *
 * Pages ask for the active list about once a minute, so the list is remembered
 * for a few seconds to keep that off the database.
 */

import type { PlatformAnnouncement, PrismaClient } from '@prisma/client';

import { NotFoundError } from '../lib/errors';
import { prisma } from '../lib/prisma';

export const ANNOUNCEMENT_MAX_LENGTH = 500;
/** The longest an announcement can be set to show: 30 days. */
export const ANNOUNCEMENT_MAX_HOURS = 720;

/** What a page needs to show an announcement. */
export interface ActiveAnnouncement {
  id: string;
  message: string;
  createdAt: Date;
  expiresAt: Date | null;
}

/** What the super admin's list shows. */
export interface AnnouncementRecord extends ActiveAnnouncement {
  endedAt: Date | null;
  status: 'active' | 'expired' | 'ended';
}

export interface IAnnouncementReader {
  /** Announcements to show right now, newest first. */
  listActive(): Promise<ActiveAnnouncement[]>;
  /** The newest announcements, active or not, for the super admin's page. */
  listRecent(limit?: number): Promise<AnnouncementRecord[]>;
}

export interface IAnnouncementWriter {
  /** `hours` is how long to show it; null shows it until it is ended. */
  create(input: { message: string; hours: number | null; adminAccountId: string }): Promise<AnnouncementRecord>;
  /** Stops showing it now. Ending one that is already over changes nothing. */
  end(id: string): Promise<AnnouncementRecord>;
}

type AnnouncementDb = Pick<PrismaClient, 'platformAnnouncement'>;

const ACTIVE_CACHE_MS = 15_000;
/** Pages show at most this many at once; older active ones wait their turn in the admin list. */
const ACTIVE_LIMIT = 5;

function statusOf(row: Pick<PlatformAnnouncement, 'expiresAt' | 'endedAt'>, now: Date): AnnouncementRecord['status'] {
  if (row.endedAt) return 'ended';
  if (row.expiresAt && row.expiresAt <= now) return 'expired';
  return 'active';
}

function toRecord(row: PlatformAnnouncement, now: Date): AnnouncementRecord {
  return {
    id: row.id,
    message: row.message,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    endedAt: row.endedAt,
    status: statusOf(row, now),
  };
}

export class AnnouncementService implements IAnnouncementReader, IAnnouncementWriter {
  private cache: { at: number; rows: ActiveAnnouncement[] } | null = null;

  constructor(
    private readonly db: AnnouncementDb = prisma,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async listActive(): Promise<ActiveAnnouncement[]> {
    const now = this.now();
    if (this.cache && now.getTime() - this.cache.at < ACTIVE_CACHE_MS) {
      // An announcement can run out while the list is remembered.
      return this.cache.rows.filter((row) => !row.expiresAt || row.expiresAt > now);
    }
    const rows = await this.db.platformAnnouncement.findMany({
      where: { endedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      orderBy: { createdAt: 'desc' },
      take: ACTIVE_LIMIT,
      select: { id: true, message: true, createdAt: true, expiresAt: true },
    });
    this.cache = { at: now.getTime(), rows };
    return rows;
  }

  async listRecent(limit = 50): Promise<AnnouncementRecord[]> {
    const now = this.now();
    const rows = await this.db.platformAnnouncement.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
    return rows.map((row) => toRecord(row, now));
  }

  async create(input: { message: string; hours: number | null; adminAccountId: string }): Promise<AnnouncementRecord> {
    const now = this.now();
    const row = await this.db.platformAnnouncement.create({
      data: {
        message: input.message.trim(),
        createdByAdminId: input.adminAccountId,
        expiresAt: input.hours === null ? null : new Date(now.getTime() + input.hours * 3_600_000),
      },
    });
    this.cache = null;
    return toRecord(row, now);
  }

  async end(id: string): Promise<AnnouncementRecord> {
    const now = this.now();
    const existing = await this.db.platformAnnouncement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Announcement not found');
    if (statusOf(existing, now) !== 'active') return toRecord(existing, now);
    const row = await this.db.platformAnnouncement.update({ where: { id }, data: { endedAt: now } });
    this.cache = null;
    return toRecord(row, now);
  }
}

export const announcements = new AnnouncementService();

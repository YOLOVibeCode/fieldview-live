/**
 * The several-page write: all or nothing, scoped to the account, what each page
 * showed kept on the log row so one UNDO puts them all back.
 */
import type { PrismaClient } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PrismaAttachWriter } from '../PrismaAttachWriter';
import type { AttachPagesWrite, UndoWrite } from '../interfaces';

const NOW = new Date('2026-12-21T21:30:00.000Z');
const OLD_URL = 'https://stream.example.com/old.m3u8';
const NEW_URL = 'https://stream.example.com/new.m3u8';
const PINNED = new Date('2026-12-21T20:00:00.000Z');
const EVENT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EVENT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TEAM = '99999999-9999-4999-8999-999999999999';

const eventRow = (title: string, slug: string, streamUrl: string | null) => ({
  title,
  eventSlug: slug,
  streamUrl,
  streamUrlPinnedAt: streamUrl ? PINNED : null,
  directStream: { slug: 'diablos' },
});

function makeTx() {
  return {
    coachTextPhone: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    directStreamEvent: {
      findFirst: vi.fn((args: { where: { id: string } }) =>
        Promise.resolve(args.where.id === EVENT_A ? eventRow('JV vs Riverside', 'jv', OLD_URL) : eventRow('JV2 vs Riverside', 'jv2', null))
      ),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    directStream: {
      findFirst: vi.fn().mockResolvedValue({ title: 'Diablos', slug: 'diablos', streamUrl: OLD_URL }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    coachTextCommand: {
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findFirst: vi.fn().mockResolvedValue(null),
    },
  };
}
type Tx = ReturnType<typeof makeTx>;

const write = (overrides: Partial<AttachPagesWrite> = {}): AttachPagesWrite => ({
  commandId: 'cmd-1',
  ownerUserId: 'user-1',
  ownerAccountId: 'account-1',
  pages: [
    { kind: 'event', id: EVENT_A },
    { kind: 'event', id: EVENT_B },
    { kind: 'team', id: TEAM },
  ],
  streamUrl: NEW_URL,
  phoneE164: '+12145550100',
  pendingId: null,
  now: NOW,
  deadlineAtMs: NOW.getTime() + 5_000,
  ...overrides,
});

const undoInput = (): UndoWrite => ({
  commandId: 'cmd-2',
  ownerUserId: 'user-1',
  ownerAccountId: 'account-1',
  now: new Date(NOW.getTime() + 60_000),
  deadlineAtMs: NOW.getTime() + 65_000,
});

describe('PrismaAttachWriter.attachPages', () => {
  let tx: Tx;
  let clockMs: number;
  let writer: PrismaAttachWriter;
  let rolledBack: boolean;

  beforeEach(() => {
    tx = makeTx();
    clockMs = NOW.getTime();
    rolledBack = false;
    const transaction = vi.fn(async (fn: (client: Tx) => Promise<unknown>) => {
      try {
        return await fn(tx);
      } catch (error) {
        rolledBack = true;
        throw error;
      }
    });
    writer = new PrismaAttachWriter({ $transaction: transaction } as unknown as PrismaClient, () => clockMs);
  });

  it('writes every page, scoped to the account, and keeps what each showed for UNDO', async () => {
    const result = await writer.attachPages(write());

    expect(result).toEqual({
      kind: 'attached',
      changed: [
        { title: 'JV vs Riverside', parentSlug: 'diablos', eventSlug: 'jv' },
        { title: 'JV2 vs Riverside', parentSlug: 'diablos', eventSlug: 'jv2' },
        { title: 'Diablos team page', parentSlug: 'diablos', eventSlug: null },
      ],
      same: [],
    });
    expect(tx.directStreamEvent.updateMany).toHaveBeenCalledWith({
      where: { id: EVENT_A, streamUrl: OLD_URL, status: 'active', directStream: { ownerAccountId: 'account-1' } },
      data: { streamUrl: NEW_URL, streamUrlPinnedAt: NOW },
    });
    expect(tx.directStream.updateMany).toHaveBeenCalledWith({
      where: { id: TEAM, ownerAccountId: 'account-1', streamUrl: OLD_URL, status: 'active' },
      data: { streamUrl: NEW_URL },
    });
    expect(tx.coachTextCommand.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reason: 'attached',
          targetEventId: EVENT_A,
          newStreamUrl: NEW_URL,
          args: {
            pages: [
              { kind: 'event', id: EVENT_A, previousStreamUrl: OLD_URL, previousPinnedAt: PINNED.toISOString() },
              { kind: 'event', id: EVENT_B, previousStreamUrl: null, previousPinnedAt: null },
              { kind: 'team', id: TEAM, previousStreamUrl: OLD_URL, previousPinnedAt: null },
            ],
          },
        }) as object,
      })
    );
  });

  it('reads pages only from the account, and only active ones', async () => {
    await writer.attachPages(write());
    expect(tx.directStreamEvent.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: EVENT_A, status: 'active', directStream: { ownerAccountId: 'account-1', status: 'active' } },
      })
    );
    expect(tx.directStream.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: TEAM, ownerAccountId: 'account-1', status: 'active' } })
    );
  });

  it('one page not found: nothing is written', async () => {
    tx.directStream.findFirst.mockResolvedValue(null);
    expect(await writer.attachPages(write())).toEqual({ kind: 'not_found' });
    expect(tx.directStreamEvent.updateMany).not.toHaveBeenCalled();
    expect(tx.coachTextCommand.update).not.toHaveBeenCalled();
  });

  it('one page changed between the read and the write: everything rolls back', async () => {
    tx.directStream.updateMany.mockResolvedValue({ count: 0 });
    expect(await writer.attachPages(write())).toEqual({ kind: 'changed' });
    expect(rolledBack).toBe(true);
  });

  it('pages already showing the stream are left out of the write', async () => {
    tx.directStream.findFirst.mockResolvedValue({ title: 'Diablos', slug: 'diablos', streamUrl: NEW_URL });
    const result = await writer.attachPages(write());
    expect(result).toMatchObject({ kind: 'attached', same: [{ title: 'Diablos team page' }] });
    expect(tx.directStream.updateMany).not.toHaveBeenCalled();
  });

  it('a closed question: nothing is read or written', async () => {
    tx.coachTextPhone.updateMany.mockResolvedValue({ count: 0 });
    expect(await writer.attachPages(write({ pendingId: 'q-1' }))).toEqual({ kind: 'question_closed' });
    expect(tx.directStreamEvent.findFirst).not.toHaveBeenCalled();
  });

  it('past the deadline: nothing starts', async () => {
    clockMs = NOW.getTime() + 10_000;
    expect(await writer.attachPages(write())).toEqual({ kind: 'late' });
  });
});

describe('PrismaAttachWriter.undo of a several-page change', () => {
  let tx: Tx;
  let writer: PrismaAttachWriter;
  let rolledBack: boolean;
  const saved = [
    { kind: 'event', id: EVENT_A, previousStreamUrl: OLD_URL, previousPinnedAt: PINNED.toISOString() },
    { kind: 'team', id: TEAM, previousStreamUrl: null, previousPinnedAt: null },
  ];

  beforeEach(() => {
    tx = makeTx();
    rolledBack = false;
    tx.coachTextCommand.findFirst.mockResolvedValue({
      id: 'cmd-1',
      reason: 'attached',
      args: { pages: saved },
      targetEventId: EVENT_A,
      previousStreamUrl: OLD_URL,
      previousPinnedAt: PINNED,
      newStreamUrl: NEW_URL,
    });
    const transaction = vi.fn(async (fn: (client: Tx) => Promise<unknown>) => {
      try {
        return await fn(tx);
      } catch (error) {
        rolledBack = true;
        throw error;
      }
    });
    writer = new PrismaAttachWriter({ $transaction: transaction } as unknown as PrismaClient, () => NOW.getTime());
  });

  it('puts every page back with a compare-and-swap on the URL the bot wrote', async () => {
    const result = await writer.undo(undoInput());

    expect(result).toEqual({
      kind: 'undone_pages',
      undone: [
        { title: 'JV vs Riverside', parentSlug: 'diablos', eventSlug: 'jv' },
        { title: 'Diablos team page', parentSlug: 'diablos', eventSlug: null },
      ],
      changed: [],
    });
    expect(tx.directStreamEvent.updateMany).toHaveBeenCalledWith({
      where: { id: EVENT_A, streamUrl: NEW_URL, directStream: { ownerAccountId: 'account-1' } },
      data: { streamUrl: OLD_URL, streamUrlPinnedAt: PINNED },
    });
    expect(tx.directStream.updateMany).toHaveBeenCalledWith({
      where: { id: TEAM, ownerAccountId: 'account-1', streamUrl: NEW_URL },
      data: { streamUrl: null },
    });
    expect(tx.coachTextCommand.updateMany).toHaveBeenCalledWith({
      where: { id: 'cmd-1', reason: 'attached' },
      data: { reason: 'undone' },
    });
  });

  it('a page changed since is left alone and named', async () => {
    tx.directStream.updateMany.mockResolvedValue({ count: 0 });
    expect(await writer.undo(undoInput())).toMatchObject({
      kind: 'undone_pages',
      undone: [{ title: 'JV vs Riverside' }],
      changed: [{ title: 'Diablos team page' }],
    });
    expect(rolledBack).toBe(false);
  });

  it('every page changed since: nothing is put back and the claim rolls back', async () => {
    tx.directStream.updateMany.mockResolvedValue({ count: 0 });
    tx.directStreamEvent.updateMany.mockResolvedValue({ count: 0 });
    expect(await writer.undo(undoInput())).toMatchObject({ kind: 'undone_pages', undone: [] });
    expect(rolledBack).toBe(true);
  });

  it('a second UNDO cannot claim the same change', async () => {
    tx.coachTextCommand.updateMany.mockResolvedValue({ count: 0 });
    expect(await writer.undo(undoInput())).toEqual({ kind: 'nothing' });
    expect(tx.directStreamEvent.updateMany).not.toHaveBeenCalled();
  });
});

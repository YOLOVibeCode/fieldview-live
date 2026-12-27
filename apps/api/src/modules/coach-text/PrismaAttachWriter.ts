/**
 * Coach text commands: changing a game's stream, on Prisma.
 *
 * One short transaction per change. It consumes the open question (when the
 * text answers one), records the change on the text's log row, and writes the
 * page last. The page write is an `updateMany` filtered on the page id, its
 * status, the URL that was read and the account read from the login on this
 * text, and it must hit exactly one row; anything else rolls everything back.
 * `DirectStreamEventService.updateEvent` is not used: it has no owner check.
 *
 * The deadline is checked before the transaction and again before the page
 * write, so no change goes out with a reply the coach will never see.
 *
 * `attachPages` does the same for up to five pages at once, game pages and team
 * pages mixed, all or nothing. What each page showed before is kept on the log
 * row's `args.pages`, so one UNDO puts them all back; a page someone changed
 * since is left alone and named in the reply.
 */

import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';

import { UNDO_WINDOW_MS } from './config';
import type {
  AttachPagesResult,
  AttachPagesWrite,
  AttachResult,
  AttachWrite,
  AttachedPage,
  IAttachWriter,
  PageTarget,
  UndoResult,
  UndoWrite,
} from './interfaces';

/** The change is a few small statements; it must never hold rows for long. */
const TRANSACTION_OPTIONS = { maxWait: 2_000, timeout: 3_000 } as const;

const PAGE_SELECT = {
  title: true,
  eventSlug: true,
  streamUrl: true,
  streamUrlPinnedAt: true,
  directStream: { select: { slug: true } },
} satisfies Prisma.DirectStreamEventSelect;

type PageRow = Prisma.DirectStreamEventGetPayload<{ select: typeof PAGE_SELECT }>;

/** What one page of a several-page change showed before it, kept for UNDO. */
const SavedPageSchema = z.object({
  kind: z.enum(['event', 'team']),
  id: z.string().uuid(),
  previousStreamUrl: z.string().nullable(),
  previousPinnedAt: z.string().datetime().nullable(),
});
const SavedPagesSchema = z.object({ pages: z.array(SavedPageSchema).min(1).max(5) });
type SavedPage = z.infer<typeof SavedPageSchema>;

/** A page as read inside the transaction, with what the write must compare against. */
interface ReadPage {
  target: PageTarget;
  page: AttachedPage;
  streamUrl: string | null;
  pinnedAt: Date | null;
}

/** Thrown inside a transaction to roll it back; mapped to a result outside. */
class Stop extends Error {
  constructor(readonly result: AttachResult | UndoResult | AttachPagesResult) {
    super(result.kind);
  }
}

function pageOf(row: PageRow): AttachedPage {
  return { title: row.title, parentSlug: row.directStream.slug, eventSlug: row.eventSlug };
}

export class PrismaAttachWriter implements IAttachWriter {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly nowMs: () => number = (): number => Date.now()
  ) {}

  async attach(input: AttachWrite): Promise<AttachResult> {
    if (this.nowMs() >= input.deadlineAtMs) {
      return { kind: 'late' };
    }
    try {
      return await this.prisma.$transaction(async (tx): Promise<AttachResult> => {
        if (input.pendingId) {
          const consumed = await tx.coachTextPhone.updateMany({
            where: { phoneE164: input.phoneE164, pendingId: input.pendingId, pendingExpiresAt: { gt: input.now } },
            data: { pendingId: null, pendingQuestion: Prisma.DbNull, pendingExpiresAt: null },
          });
          if (consumed.count !== 1) {
            return { kind: 'question_closed' };
          }
        }

        const page = await tx.directStreamEvent.findFirst({
          where: {
            id: input.eventId,
            status: 'active',
            directStream: { ownerAccountId: input.ownerAccountId, status: 'active' },
          },
          select: PAGE_SELECT,
        });
        if (!page) {
          return { kind: 'not_found' };
        }
        if (page.streamUrl === input.streamUrl) {
          return { kind: 'same', page: pageOf(page) };
        }

        await tx.coachTextCommand.update({
          where: { id: input.commandId },
          data: {
            action: 'attach',
            status: 'done',
            reason: 'attached',
            ownerUserId: input.ownerUserId,
            ownerAccountId: input.ownerAccountId,
            targetEventId: input.eventId,
            previousStreamUrl: page.streamUrl,
            previousPinnedAt: page.streamUrlPinnedAt,
            newStreamUrl: input.streamUrl,
          },
        });

        if (this.nowMs() >= input.deadlineAtMs) {
          throw new Stop({ kind: 'late' });
        }
        // Last, so nothing above can leave a changed page behind.
        const written = await tx.directStreamEvent.updateMany({
          where: {
            id: input.eventId,
            status: 'active',
            streamUrl: page.streamUrl,
            directStream: { ownerAccountId: input.ownerAccountId },
          },
          data: { streamUrl: input.streamUrl, streamUrlPinnedAt: input.now },
        });
        if (written.count !== 1) {
          throw new Stop({ kind: 'changed' });
        }
        return { kind: 'attached', page: pageOf(page) };
      }, TRANSACTION_OPTIONS);
    } catch (error) {
      if (error instanceof Stop) {
        return error.result as AttachResult;
      }
      throw error;
    }
  }

  async attachPages(input: AttachPagesWrite): Promise<AttachPagesResult> {
    if (this.nowMs() >= input.deadlineAtMs) {
      return { kind: 'late' };
    }
    try {
      return await this.prisma.$transaction(async (tx): Promise<AttachPagesResult> => {
        if (input.pendingId) {
          const consumed = await tx.coachTextPhone.updateMany({
            where: { phoneE164: input.phoneE164, pendingId: input.pendingId, pendingExpiresAt: { gt: input.now } },
            data: { pendingId: null, pendingQuestion: Prisma.DbNull, pendingExpiresAt: null },
          });
          if (consumed.count !== 1) {
            return { kind: 'question_closed' };
          }
        }
        const read: ReadPage[] = [];
        for (const target of input.pages) {
          const found = await readPage(tx, target, input.ownerAccountId, true);
          if (!found) {
            return { kind: 'not_found' };
          }
          read.push(found);
        }
        const toChange = read.filter((entry) => entry.streamUrl !== input.streamUrl);
        const same = read.filter((entry) => entry.streamUrl === input.streamUrl).map((entry) => entry.page);
        if (toChange.length === 0) {
          return { kind: 'same', pages: same };
        }
        const saved: SavedPage[] = toChange.map((entry) => ({
          kind: entry.target.kind,
          id: entry.target.id,
          previousStreamUrl: entry.streamUrl,
          previousPinnedAt: entry.pinnedAt ? entry.pinnedAt.toISOString() : null,
        }));
        const firstEvent = toChange.find((entry) => entry.target.kind === 'event');
        await tx.coachTextCommand.update({
          where: { id: input.commandId },
          data: {
            action: 'attach',
            status: 'done',
            reason: 'attached',
            ownerUserId: input.ownerUserId,
            ownerAccountId: input.ownerAccountId,
            targetEventId: firstEvent ? firstEvent.target.id : null,
            previousStreamUrl: toChange[0].streamUrl,
            previousPinnedAt: toChange[0].pinnedAt,
            newStreamUrl: input.streamUrl,
            args: { pages: saved },
          },
        });
        if (this.nowMs() >= input.deadlineAtMs) {
          throw new Stop({ kind: 'late' });
        }
        for (const entry of toChange) {
          const count = await writePage(tx, entry.target, input.ownerAccountId, {
            expectUrl: entry.streamUrl,
            streamUrl: input.streamUrl,
            pinnedAt: input.now,
            activeOnly: true,
          });
          if (count !== 1) {
            throw new Stop({ kind: 'changed' });
          }
        }
        return { kind: 'attached', changed: toChange.map((entry) => entry.page), same };
      }, TRANSACTION_OPTIONS);
    } catch (error) {
      if (error instanceof Stop) {
        return error.result as AttachPagesResult;
      }
      throw error;
    }
  }

  async undo(input: UndoWrite): Promise<UndoResult> {
    if (this.nowMs() >= input.deadlineAtMs) {
      return { kind: 'late' };
    }
    try {
      return await this.prisma.$transaction(async (tx): Promise<UndoResult> => {
        const last = await tx.coachTextCommand.findFirst({
          where: {
            ownerAccountId: input.ownerAccountId,
            action: 'attach',
            status: 'done',
            createdAt: { gte: new Date(input.now.getTime() - UNDO_WINDOW_MS) },
          },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            reason: true,
            args: true,
            targetEventId: true,
            previousStreamUrl: true,
            previousPinnedAt: true,
            newStreamUrl: true,
          },
        });
        if (!last || last.reason !== 'attached' || !last.newStreamUrl) {
          return { kind: 'nothing' };
        }
        const several = SavedPagesSchema.safeParse(last.args);
        if (several.success) {
          return this.undoPages(tx, input, { id: last.id, newStreamUrl: last.newStreamUrl }, several.data.pages);
        }
        if (!last.targetEventId) {
          return { kind: 'nothing' };
        }

        const page = await tx.directStreamEvent.findFirst({
          where: { id: last.targetEventId, directStream: { ownerAccountId: input.ownerAccountId } },
          select: PAGE_SELECT,
        });
        if (!page) {
          return { kind: 'nothing' };
        }

        // Claims the change, so two UNDO texts cannot both put it back.
        const claimed = await tx.coachTextCommand.updateMany({
          where: { id: last.id, reason: 'attached' },
          data: { reason: 'undone' },
        });
        if (claimed.count !== 1) {
          return { kind: 'nothing' };
        }

        await tx.coachTextCommand.update({
          where: { id: input.commandId },
          data: {
            action: 'undo',
            ownerUserId: input.ownerUserId,
            ownerAccountId: input.ownerAccountId,
            targetEventId: last.targetEventId,
            previousStreamUrl: last.newStreamUrl,
            previousPinnedAt: page.streamUrlPinnedAt,
            newStreamUrl: last.previousStreamUrl,
            args: { undoOf: last.id },
          },
        });

        if (this.nowMs() >= input.deadlineAtMs) {
          throw new Stop({ kind: 'late' });
        }
        // A compare-and-swap on the URL the bot wrote: a page changed since is left alone.
        const written = await tx.directStreamEvent.updateMany({
          where: {
            id: last.targetEventId,
            streamUrl: last.newStreamUrl,
            directStream: { ownerAccountId: input.ownerAccountId },
          },
          data: { streamUrl: last.previousStreamUrl, streamUrlPinnedAt: last.previousPinnedAt },
        });
        if (written.count !== 1) {
          throw new Stop({ kind: 'changed', page: pageOf(page) });
        }
        return { kind: 'undone', page: pageOf(page) };
      }, TRANSACTION_OPTIONS);
    } catch (error) {
      if (error instanceof Stop) {
        return error.result as UndoResult;
      }
      throw error;
    }
  }

  /** UNDO of a several-page change: each page the bot wrote is put back; a page changed since is left alone. */
  private async undoPages(
    tx: Prisma.TransactionClient,
    input: UndoWrite,
    last: { id: string; newStreamUrl: string },
    pages: SavedPage[]
  ): Promise<UndoResult> {
    const claimed = await tx.coachTextCommand.updateMany({
      where: { id: last.id, reason: 'attached' },
      data: { reason: 'undone' },
    });
    if (claimed.count !== 1) {
      return { kind: 'nothing' };
    }
    await tx.coachTextCommand.update({
      where: { id: input.commandId },
      data: {
        action: 'undo',
        ownerUserId: input.ownerUserId,
        ownerAccountId: input.ownerAccountId,
        previousStreamUrl: last.newStreamUrl,
        newStreamUrl: pages[0].previousStreamUrl,
        args: { undoOf: last.id, pages },
      },
    });
    if (this.nowMs() >= input.deadlineAtMs) {
      throw new Stop({ kind: 'late' });
    }
    const undone: AttachedPage[] = [];
    const changed: AttachedPage[] = [];
    for (const saved of pages) {
      const target: PageTarget = { kind: saved.kind, id: saved.id };
      const found = await readPage(tx, target, input.ownerAccountId, false);
      if (!found) {
        continue;
      }
      const count = await writePage(tx, target, input.ownerAccountId, {
        expectUrl: last.newStreamUrl,
        streamUrl: saved.previousStreamUrl,
        pinnedAt: saved.previousPinnedAt ? new Date(saved.previousPinnedAt) : null,
        activeOnly: false,
      });
      (count === 1 ? undone : changed).push(found.page);
    }
    if (undone.length === 0) {
      if (changed.length === 0) {
        return { kind: 'nothing' };
      }
      // Nothing was put back: roll the claim back too, so the log stays true.
      throw new Stop({ kind: 'undone_pages', undone, changed });
    }
    return { kind: 'undone_pages', undone, changed };
  }
}

/** One page of the account, game or team, with what it shows now. Null when it is not the account's. */
async function readPage(
  tx: Prisma.TransactionClient,
  target: PageTarget,
  ownerAccountId: string,
  activeOnly: boolean
): Promise<ReadPage | null> {
  if (target.kind === 'event') {
    const row = await tx.directStreamEvent.findFirst({
      where: {
        id: target.id,
        ...(activeOnly ? { status: 'active', directStream: { ownerAccountId, status: 'active' } } : { directStream: { ownerAccountId } }),
      },
      select: PAGE_SELECT,
    });
    return row ? { target, page: pageOf(row), streamUrl: row.streamUrl, pinnedAt: row.streamUrlPinnedAt } : null;
  }
  const team = await tx.directStream.findFirst({
    where: { id: target.id, ownerAccountId, ...(activeOnly ? { status: 'active' } : {}) },
    select: { title: true, slug: true, streamUrl: true },
  });
  return team
    ? { target, page: { title: `${team.title} team page`, parentSlug: team.slug, eventSlug: null }, streamUrl: team.streamUrl, pinnedAt: null }
    : null;
}

/** A compare-and-swap on one page's URL, scoped to the account. Returns the rows written: 1 or 0. */
async function writePage(
  tx: Prisma.TransactionClient,
  target: PageTarget,
  ownerAccountId: string,
  change: { expectUrl: string | null; streamUrl: string | null; pinnedAt: Date | null; activeOnly: boolean }
): Promise<number> {
  if (target.kind === 'event') {
    const written = await tx.directStreamEvent.updateMany({
      where: {
        id: target.id,
        streamUrl: change.expectUrl,
        ...(change.activeOnly ? { status: 'active' } : {}),
        directStream: { ownerAccountId },
      },
      data: { streamUrl: change.streamUrl, streamUrlPinnedAt: change.pinnedAt },
    });
    return written.count;
  }
  const written = await tx.directStream.updateMany({
    where: { id: target.id, ownerAccountId, streamUrl: change.expectUrl, ...(change.activeOnly ? { status: 'active' } : {}) },
    data: { streamUrl: change.streamUrl },
  });
  return written.count;
}

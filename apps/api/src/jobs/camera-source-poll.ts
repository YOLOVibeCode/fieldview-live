/**
 * One pass per eligible owner. No in-memory session, so a deploy mid-game
 * still attaches on the next minute.
 */

import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { createLiveStreamSyncer } from '../modules/camera-sources';
import {
  attachWindow,
  isFiveMinuteTick,
  isFrequentAttach,
} from '../modules/camera-sources/matching/attachWindows';

interface AttachableGameRow {
  scheduledStartAt: Date | null;
  directStream: { ownerAccountId: string };
}

export interface CameraPollDeps {
  now?: Date;
  prisma?: {
    directStreamEvent: {
      findMany: (args: unknown) => Promise<AttachableGameRow[]>;
    };
  };
  syncOwner?: (ownerAccountId: string) => Promise<void>;
}

async function defaultSync(ownerAccountId: string): Promise<void> {
  await createLiveStreamSyncer().syncOwner(ownerAccountId);
}

function ownersToSync(rows: AttachableGameRow[], now: Date): string[] {
  const frequent = new Set<string>();
  const cadence = new Set<string>();
  for (const row of rows) {
    const ownerAccountId = row.directStream.ownerAccountId;
    if (!row.scheduledStartAt) continue;
    if (isFrequentAttach(row.scheduledStartAt, now)) {
      frequent.add(ownerAccountId);
    } else {
      cadence.add(ownerAccountId);
    }
  }
  const owners = new Set(frequent);
  if (isFiveMinuteTick(now)) {
    for (const ownerAccountId of cadence) owners.add(ownerAccountId);
  }
  return [...owners];
}

const ATTACH_SELECT = {
  scheduledStartAt: true,
  directStream: { select: { ownerAccountId: true } },
} as const;

export async function checkAndPollCameraSources(deps: CameraPollDeps = {}): Promise<void> {
  const now = deps.now ?? new Date();
  const syncOwner = deps.syncOwner ?? defaultSync;
  const window = attachWindow(now);
  const query = {
    where: {
      status: 'active',
      streamUrlPinnedAt: null,
      scheduledStartAt: window,
      directStream: {
        ownerAccount: {
          cameraSources: { some: { status: 'active' } },
        },
      },
    },
    select: ATTACH_SELECT,
  };

  const events: AttachableGameRow[] = deps.prisma
    ? await deps.prisma.directStreamEvent.findMany(query)
    : await prisma.directStreamEvent.findMany(query);

  for (const ownerAccountId of ownersToSync(events, now)) {
    try {
      await syncOwner(ownerAccountId);
      logger.info({ ownerAccountId }, 'Camera source attach pass');
    } catch (err) {
      logger.error({ err, ownerAccountId }, 'Camera source attach pass failed');
    }
  }
}

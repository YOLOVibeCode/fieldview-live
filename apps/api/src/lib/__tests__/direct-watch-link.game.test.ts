/** A parent who paid for one game is not told they already have access to another. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  viewerIdentity: { findMany: vi.fn() },
  entitlement: { findFirst: vi.fn() },
}));
vi.mock('../prisma', () => ({ prisma: db }));

import { findActiveDirectEntitlement } from '../direct-watch-link';

beforeEach(() => {
  vi.clearAllMocks();
  db.viewerIdentity.findMany.mockResolvedValue([{ id: 'v1' }]);
  db.entitlement.findFirst.mockResolvedValue({ tokenId: 'tok' });
});

const purchaseFilter = () => db.entitlement.findFirst.mock.calls[0][0].where.purchase;

describe('findActiveDirectEntitlement', () => {
  it('for a game, accepts a ticket for that game or a team-wide one', async () => {
    await findActiveDirectEntitlement('ds-1', 'a@example.com', 'game-1');

    expect(purchaseFilter()).toMatchObject({
      directStreamId: 'ds-1',
      OR: [{ directStreamEventId: 'game-1' }, { directStreamEventId: null }],
    });
  });

  it('for the team page, accepts only a team-wide ticket', async () => {
    await findActiveDirectEntitlement('ds-1', 'a@example.com');

    expect(purchaseFilter()).toMatchObject({ directStreamId: 'ds-1', directStreamEventId: null });
  });

  it('finds nothing for an email that never bought', async () => {
    db.viewerIdentity.findMany.mockResolvedValue([]);

    expect(await findActiveDirectEntitlement('ds-1', 'a@example.com', 'game-1')).toBeNull();
    expect(db.entitlement.findFirst).not.toHaveBeenCalled();
  });
});

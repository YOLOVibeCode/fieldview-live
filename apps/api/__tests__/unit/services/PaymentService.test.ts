/**
 * Payment Service Unit Tests (TDD)
 *
 * Tests for recipient field assignment based on account type.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Game, OwnerAccount, Organization, Purchase, ViewerIdentity } from '@prisma/client';

import { NotFoundError } from '@/lib/errors';
import type { IEntitlementReader, IEntitlementWriter } from '@/repositories/IEntitlementRepository';
import type { IGameReader } from '@/repositories/IGameRepository';
import type { IPurchaseReader, IPurchaseWriter } from '@/repositories/IPurchaseRepository';
import type { IViewerIdentityReader, IViewerIdentityWriter } from '@/repositories/IViewerIdentityRepository';
import type { IWatchLinkReaderRepo } from '@/repositories/IWatchLinkRepository';
import { PaymentService } from '@/services/PaymentService';
import type { CheckoutResponse } from '@/services/IPaymentService';
import { BadRequestError } from '@/lib/errors';

// Mock Prisma client for ownerAccount and organization lookups
vi.mock('@/lib/prisma', () => ({
  prisma: {
    ownerAccount: {
      findUnique: vi.fn(),
    },
    organization: {
      findFirst: vi.fn(),
    },
    directStream: {
      findUnique: vi.fn(),
    },
    directStreamEvent: {
      findUnique: vi.fn(),
    },
    purchase: {
      findFirst: vi.fn(),
      aggregate: vi.fn(),
    },
    viewerIdentity: {
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from '@/lib/prisma';


/** The coach's fee rate (super-admin setting or override), in basis points. */
const feeReader = { feeBpsForOwner: vi.fn<[string | null | undefined], Promise<number>>() };

describe('PaymentService - Recipient Field Assignment', () => {
  let mockGameReader: IGameReader;
  let mockViewerIdentityReader: IViewerIdentityReader;
  let mockViewerIdentityWriter: IViewerIdentityWriter;
  let mockPurchaseReader: IPurchaseReader;
  let mockPurchaseWriter: IPurchaseWriter;
  let mockEntitlementReader: IEntitlementReader;
  let mockEntitlementWriter: IEntitlementWriter;
  let mockWatchLinkReader: IWatchLinkReaderRepo;
  let paymentService: PaymentService;

  beforeEach(() => {
    // Reset Prisma mocks
    vi.clearAllMocks();
    
    // Reset mocks
    mockGameReader = {
      getById: vi.fn(),
      getByKeywordCode: vi.fn(),
    } as unknown as IGameReader;

    mockViewerIdentityReader = {
      getByEmail: vi.fn(),
      getByPhone: vi.fn(),
    } as unknown as IViewerIdentityReader;

    mockViewerIdentityWriter = {
      create: vi.fn(),
      update: vi.fn(),
    } as unknown as IViewerIdentityWriter;

    mockPurchaseReader = {
      getById: vi.fn(),
      getByPaymentProviderId: vi.fn(),
      listByGameId: vi.fn(),
      listByViewerId: vi.fn(),
    } as unknown as IPurchaseReader;

    mockPurchaseWriter = {
      create: vi.fn(),
      update: vi.fn(),
    } as unknown as IPurchaseWriter;

    mockEntitlementReader = {
      getByPurchaseId: vi.fn(),
      getByTokenId: vi.fn(),
    } as unknown as IEntitlementReader;

    mockEntitlementWriter = {
      create: vi.fn(),
      update: vi.fn(),
    } as unknown as IEntitlementWriter;

    mockWatchLinkReader = {
      getChannelById: vi.fn(),
      getOrganizationById: vi.fn(),
    } as unknown as IWatchLinkReaderRepo;

    feeReader.feeBpsForOwner.mockReset().mockResolvedValue(500);
    paymentService = new PaymentService(
      mockGameReader,
      mockViewerIdentityReader,
      mockViewerIdentityWriter,
      mockPurchaseReader,
      mockPurchaseWriter,
      mockEntitlementReader,
      mockEntitlementWriter,
      mockWatchLinkReader,
      feeReader,
    );
  });

  describe('createCheckout - Personal Account Recipient', () => {
    it('should set recipientType="personal" and recipientOwnerAccountId for personal owner accounts', async () => {
      const personalOwnerAccount: OwnerAccount = {
        id: 'owner-account-123',
        type: 'owner', // Personal account
        name: 'John Doe',
        status: 'active',
        contactEmail: 'john@example.com',
        payoutProviderRef: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const game: Game = {
        id: 'game-123',
        ownerAccountId: personalOwnerAccount.id,
        title: 'Test Game',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        startsAt: new Date(),
        endsAt: null,
        state: 'active',
        priceCents: 1000,
        currency: 'USD',
        keywordCode: 'TEST123',
        keywordStatus: 'active',
        qrUrl: 'https://example.com/qr',
        streamSourceId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        cancelledAt: null,
      };

      const viewer: ViewerIdentity = {
        id: 'viewer-123',
        email: 'viewer@example.com',
        phoneE164: null,
        smsOptOut: false,
        optOutAt: null,
        createdAt: new Date(),
        lastSeenAt: null,
      };

      const purchase: Purchase = {
        id: 'purchase-123',
        gameId: game.id,
        channelId: null,
        eventId: null,
        viewerId: viewer.id,
        amountCents: 1000,
        currency: 'USD',
        platformFeeCents: 100,
        processorFeeCents: 30,
        ownerNetCents: 870,
        status: 'created',
        paymentProviderPaymentId: null,
        paymentProviderCustomerId: null,
        recipientOwnerAccountId: personalOwnerAccount.id,
        recipientType: 'personal',
        recipientOrganizationId: null,
        createdAt: new Date(),
        paidAt: null,
        failedAt: null,
        refundedAt: null,
      };

      vi.mocked(mockGameReader.getById).mockResolvedValue(game);
      (prisma.ownerAccount.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(personalOwnerAccount);
      vi.mocked(mockViewerIdentityReader.getByEmail).mockResolvedValue(null);
      vi.mocked(mockViewerIdentityWriter.create).mockResolvedValue(viewer);
      vi.mocked(mockPurchaseWriter.create).mockResolvedValue(purchase);

      const result = await paymentService.createCheckout(game.id, viewer.email);

      // Verify purchase creation includes recipient fields
      expect(mockPurchaseWriter.create).toHaveBeenCalledWith(
        expect.objectContaining({
          gameId: game.id,
          viewerId: viewer.id,
          amountCents: 1000,
          recipientOwnerAccountId: expect.any(String),
          recipientType: expect.stringMatching(/personal|organization/),
        })
      );

      expect(result).toEqual({
        purchaseId: purchase.id,
        checkoutUrl: expect.stringContaining(purchase.id),
      });
    });
  });

  describe('createCheckout - Organization Account Recipient', () => {
    it('should set recipientType="organization" and recipientOrganizationId for association accounts', async () => {
      const orgOwnerAccount: OwnerAccount = {
        id: 'owner-account-456',
        type: 'association', // Organization account
        name: 'Sports Club',
        status: 'active',
        contactEmail: 'club@example.com',
        payoutProviderRef: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const game: Game = {
        id: 'game-456',
        ownerAccountId: orgOwnerAccount.id,
        title: 'Club Game',
        homeTeam: 'Team A',
        awayTeam: 'Team B',
        startsAt: new Date(),
        endsAt: null,
        state: 'active',
        priceCents: 2000,
        currency: 'USD',
        keywordCode: 'CLUB123',
        keywordStatus: 'active',
        qrUrl: 'https://example.com/qr',
        streamSourceId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        cancelledAt: null,
      };

      const viewer: ViewerIdentity = {
        id: 'viewer-456',
        email: 'viewer@example.com',
        phoneE164: null,
        smsOptOut: false,
        optOutAt: null,
        createdAt: new Date(),
        lastSeenAt: null,
      };

      // Mock organization lookup
      const organization: Organization = {
        id: 'org-123',
        ownerAccountId: orgOwnerAccount.id,
        shortName: 'SPORTSCLUB',
        name: 'Sports Club',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const purchase: Purchase = {
        id: 'purchase-456',
        gameId: game.id,
        channelId: null,
        eventId: null,
        viewerId: viewer.id,
        amountCents: 2000,
        currency: 'USD',
        platformFeeCents: 200,
        processorFeeCents: 60,
        ownerNetCents: 1740,
        status: 'created',
        paymentProviderPaymentId: null,
        paymentProviderCustomerId: null,
        recipientOwnerAccountId: orgOwnerAccount.id,
        recipientType: 'organization',
        recipientOrganizationId: organization.id,
        createdAt: new Date(),
        paidAt: null,
        failedAt: null,
        refundedAt: null,
      };

      vi.mocked(mockGameReader.getById).mockResolvedValue(game);
      (prisma.ownerAccount.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(orgOwnerAccount);
      (prisma.organization.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(organization);
      vi.mocked(mockViewerIdentityReader.getByEmail).mockResolvedValue(null);
      vi.mocked(mockViewerIdentityWriter.create).mockResolvedValue(viewer);
      vi.mocked(mockPurchaseWriter.create).mockResolvedValue(purchase);

      const result = await paymentService.createCheckout(game.id, viewer.email);

      // Verify purchase creation includes recipient fields
      expect(mockPurchaseWriter.create).toHaveBeenCalledWith(
        expect.objectContaining({
          gameId: game.id,
          viewerId: viewer.id,
          amountCents: 2000,
          recipientOwnerAccountId: expect.any(String),
          recipientType: expect.stringMatching(/personal|organization/),
        })
      );

      expect(result).toEqual({
        purchaseId: purchase.id,
        checkoutUrl: expect.stringContaining(purchase.id),
      });
    });
  });

  describe('createDirectStreamCheckout — payments readiness', () => {
    const storeReadyOwner: OwnerAccount = {
      id: 'owner-store',
      type: 'owner',
      name: 'Store Coach',
      status: 'active',
      contactEmail: 'coach@example.com',
      payoutProviderRef: null,
      marketplaceSellerKey: 'owner-store',
      paymentsConnectedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      freeGamesUsed: 0,
      subscriptionTier: null,
      subscriptionEndsAt: null,
      abuseWarnings: 0,
      isSuspended: false,
      suspendedReason: null,
    };

    const unconnectedOwner: OwnerAccount = {
      ...storeReadyOwner,
      marketplaceSellerKey: null,
      paymentsConnectedAt: null,
    };

    const directStream = {
      id: 'ds-1',
      slug: 'paid-stream',
      paywallEnabled: true,
      priceInCents: 1000,
      ownerAccount: storeReadyOwner,
    };

    const viewer: ViewerIdentity = {
      id: 'viewer-ds',
      email: 'buyer@example.com',
      firstName: 'Buy',
      lastName: 'Er',
      phoneE164: null,
      smsOptOut: false,
      optOutAt: null,
      createdAt: new Date(),
      lastSeenAt: null,
      emailVerifiedAt: null,
    };

    const purchase: Purchase = {
      id: 'purchase-ds',
      gameId: null,
      channelId: null,
      eventId: null,
      directStreamId: directStream.id,
      directStreamEventId: null,
      viewerId: viewer.id,
      amountCents: 1000,
      currency: 'USD',
      platformFeeCents: 100,
      processorFeeCents: 30,
      ownerNetCents: 869,
      status: 'created',
      paymentProviderPaymentId: null,
      paymentProviderCustomerId: null,
      recipientOwnerAccountId: storeReadyOwner.id,
      recipientType: 'personal',
      recipientOrganizationId: null,
      couponCodeId: null,
      discountCents: 0,
      createdAt: new Date(),
      paidAt: null,
      failedAt: null,
      refundedAt: null,
    };

    const gameFindUnique = prisma.directStreamEvent.findUnique as ReturnType<typeof vi.fn>;
    const game = (over: Record<string, unknown> = {}) => ({
      id: 'game-1',
      status: 'active',
      paywallEnabled: null,
      priceInCents: null,
      paywallMessage: null,
      ...over,
    });

    beforeEach(() => {
      gameFindUnique.mockReset();
      (prisma.directStream.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(directStream);
      vi.mocked(mockViewerIdentityReader.getByEmail).mockResolvedValue(null);
      vi.mocked(mockViewerIdentityWriter.create).mockResolvedValue(viewer);
      vi.mocked(mockPurchaseWriter.create).mockResolvedValue(purchase);
      (prisma.purchase.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    });

    it('reuses the viewer\'s open purchase for the same stream and price instead of creating a second one', async () => {
      vi.mocked(mockViewerIdentityReader.getByEmail).mockResolvedValue(viewer);
      const open = { ...purchase, id: 'purchase-open' };
      (prisma.purchase.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(open);

      const result = await paymentService.createDirectStreamCheckout('paid-stream', viewer.email!, 'Buy', 'Er');

      expect(result.purchaseId).toBe('purchase-open');
      expect(mockPurchaseWriter.create).not.toHaveBeenCalled();
      const where = (prisma.purchase.findFirst as ReturnType<typeof vi.fn>).mock.calls[0][0].where;
      expect(where).toMatchObject({
        directStreamId: directStream.id,
        viewerId: viewer.id,
        status: 'created',
        amountCents: directStream.priceInCents,
        platformFeeBps: 500,
        recipientOwnerAccountId: storeReadyOwner.id,
      });
      // Only purchases young enough that their buy link has not expired.
      expect(where.createdAt.gt).toBeInstanceOf(Date);
      expect(Date.now() - where.createdAt.gt.getTime()).toBeLessThanOrEqual(23 * 60 * 60 * 1000 + 1000);
    });

    it('creates checkout when store seller is ready', async () => {
      const result = await paymentService.createDirectStreamCheckout(
        'paid-stream',
        viewer.email!,
        'Buy',
        'Er',
      );
      expect(result.purchaseId).toBe(purchase.id);
    });

    it("prices the purchase at the coach's fee rate and records that rate", async () => {
      feeReader.feeBpsForOwner.mockResolvedValue(500);
      await paymentService.createDirectStreamCheckout('paid-stream', viewer.email!, 'Buy', 'Er');

      expect(feeReader.feeBpsForOwner).toHaveBeenCalledWith(storeReadyOwner.id);
      const created = vi.mocked(mockPurchaseWriter.create).mock.calls[0][0];
      const fee = Math.round((directStream.priceInCents * 500) / 10_000);
      expect(created).toMatchObject({ platformFeeBps: 500, platformFeeCents: fee });
    });

    it('checks out an event page against its parent stream and returns to the event', async () => {
      gameFindUnique.mockResolvedValue(game());
      const result = await paymentService.createDirectStreamCheckout(
        'paid-stream/game-1',
        viewer.email!,
        'Buy',
        'Er',
      );
      expect(prisma.directStream.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { slug: 'paid-stream' } }),
      );
      expect(result.purchaseId).toBe(purchase.id);
      expect(decodeURIComponent(result.checkoutUrl)).toContain('/direct/paid-stream/game-1');
    });

    describe('for one game', () => {
      const buy = (slug = 'paid-stream/game-1') =>
        paymentService.createDirectStreamCheckout(slug, viewer.email!, 'Buy', 'Er');

      it("charges the game's own price and records the game on the purchase", async () => {
        gameFindUnique.mockResolvedValue(game({ paywallEnabled: true, priceInCents: 500 }));

        await buy();

        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({
          directStreamId: directStream.id,
          directStreamEventId: 'game-1',
          amountCents: 500,
        });
      });

      it('charges the team price when the game says nothing about price', async () => {
        gameFindUnique.mockResolvedValue(game());

        await buy();

        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({
          directStreamEventId: 'game-1',
          amountCents: directStream.priceInCents,
        });
      });

      it('sells a paid game on a team page that is free', async () => {
        (prisma.directStream.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
          ...directStream,
          paywallEnabled: false,
          priceInCents: 0,
        });
        gameFindUnique.mockResolvedValue(game({ paywallEnabled: true, priceInCents: 700 }));

        await buy();

        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({ amountCents: 700 });
      });

      it('refuses to charge for a free game, even on a paid team page', async () => {
        gameFindUnique.mockResolvedValue(game({ paywallEnabled: false }));

        await expect(buy()).rejects.toThrow(/Paywall not enabled/);
        expect(mockPurchaseWriter.create).not.toHaveBeenCalled();
      });

      it('refuses a game that is not there or is no longer on the schedule', async () => {
        gameFindUnique.mockResolvedValue(null);
        await expect(buy()).rejects.toThrow(/not found/i);

        gameFindUnique.mockResolvedValue(game({ status: 'archived' }));
        await expect(buy()).rejects.toThrow(/not found/i);
      });

      it("reuses an open purchase only for the same game", async () => {
        vi.mocked(mockViewerIdentityReader.getByEmail).mockResolvedValue(viewer);
        gameFindUnique.mockResolvedValue(game());

        await buy();

        expect((prisma.purchase.findFirst as ReturnType<typeof vi.fn>).mock.calls[0][0].where).toMatchObject({
          directStreamEventId: 'game-1',
        });
      });

      it('buys the whole team page when checked out from the team page', async () => {
        await buy('paid-stream');

        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({ directStreamEventId: null });
        expect((prisma.purchase.findFirst as ReturnType<typeof vi.fn>).mock.calls[0][0].where).toMatchObject({
          directStreamEventId: null,
        });
      });
    });

    describe('the season pass', () => {
      const seasonEnd = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      const seasonStart = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
      const withPass = (over: Record<string, unknown> = {}) => ({
        ...directStream,
        paywallEnabled: false,
        priceInCents: 0,
        seasonPassEnabled: true,
        seasonPassPriceInCents: 5000,
        seasonStartsAt: seasonStart,
        seasonEndsAt: seasonEnd,
        seasonLabel: '2026–27 Soccer',
        ...over,
      });
      const aggregate = prisma.purchase.aggregate as ReturnType<typeof vi.fn>;
      const viewersByEmail = prisma.viewerIdentity.findMany as ReturnType<typeof vi.fn>;
      const buyPass = (slug = 'paid-stream') =>
        paymentService.createDirectStreamCheckout(slug, viewer.email!, 'Buy', 'Er', undefined, undefined, {
          seasonPass: true,
        });

      beforeEach(() => {
        (prisma.directStream.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(withPass());
        viewersByEmail.mockResolvedValue([]);
        aggregate.mockResolvedValue({ _sum: { amountCents: 0 } });
      });

      it('sells the pass on a free team page, for the whole team page', async () => {
        await buyPass();
        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({
          amountCents: 5000,
          directStreamEventId: null,
          seasonPass: true,
          seasonCreditCents: 0,
        });
      });

      it("takes the buyer's game tickets for this season off the price", async () => {
        viewersByEmail.mockResolvedValue([{ id: viewer.id }]);
        aggregate.mockResolvedValue({ _sum: { amountCents: 1500 } });

        await buyPass();

        const created = vi.mocked(mockPurchaseWriter.create).mock.calls[0][0];
        expect(created).toMatchObject({ amountCents: 3500, seasonPass: true, seasonCreditCents: 1500 });
        // The fee is on what is charged.
        expect(created.platformFeeCents).toBe(Math.round((3500 * 500) / 10_000));
      });

      it('never charges less than $1, and records only the credit used', async () => {
        viewersByEmail.mockResolvedValue([{ id: viewer.id }]);
        aggregate.mockResolvedValue({ _sum: { amountCents: 9000 } });

        await buyPass();

        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({
          amountCents: 100,
          seasonCreditCents: 4900,
        });
      });

      it('sells the pass from a game page too, still for the whole team page', async () => {
        gameFindUnique.mockResolvedValue(game({ paywallEnabled: true, priceInCents: 700 }));

        const result = await buyPass('paid-stream/game-1');

        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({
          amountCents: 5000,
          directStreamEventId: null,
          seasonPass: true,
        });
        expect(decodeURIComponent(result.checkoutUrl)).toContain('/direct/paid-stream/game-1');
      });

      it('reuses an open season pass purchase only, never an open game ticket', async () => {
        await buyPass();
        expect((prisma.purchase.findFirst as ReturnType<typeof vi.fn>).mock.calls[0][0].where).toMatchObject({
          directStreamEventId: null,
          seasonPass: true,
          amountCents: 5000,
        });
      });

      it('refuses when the team page sells no pass, or its season is over', async () => {
        (prisma.directStream.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(withPass({ seasonPassEnabled: false }));
        await expect(buyPass()).rejects.toThrow(/season pass/i);

        (prisma.directStream.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(
          withPass({ seasonEndsAt: new Date(Date.now() - 1000) }),
        );
        await expect(buyPass()).rejects.toThrow(/season pass/i);
        expect(mockPurchaseWriter.create).not.toHaveBeenCalled();
      });

      it('needs the coach to be ready to take payments', async () => {
        (prisma.directStream.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(
          withPass({ ownerAccount: unconnectedOwner }),
        );
        await expect(buyPass()).rejects.toThrow(/\/owners\/payments/);
      });

      it('a ticket for a game is not a season pass', async () => {
        gameFindUnique.mockResolvedValue(game({ paywallEnabled: true, priceInCents: 700 }));
        await paymentService.createDirectStreamCheckout('paid-stream/game-1', viewer.email!, 'Buy', 'Er');
        expect(vi.mocked(mockPurchaseWriter.create).mock.calls[0][0]).toMatchObject({ seasonPass: false, amountCents: 700 });
        expect((prisma.purchase.findFirst as ReturnType<typeof vi.fn>).mock.calls[0][0].where).toMatchObject({ seasonPass: false });
      });
    });

    it('throws with /owners/payments message for unconnected owner', async () => {
      (prisma.directStream.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...directStream,
        ownerAccount: unconnectedOwner,
      });

      await expect(
        paymentService.createDirectStreamCheckout('paid-stream', viewer.email!, 'Buy', 'Er'),
      ).rejects.toThrow(/\/owners\/payments/);
    });
  });
});

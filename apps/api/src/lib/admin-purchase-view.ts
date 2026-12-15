/**
 * One row of the super-admin purchases list. A paid game (DirectStream) purchase
 * has no game, so it carries its stream instead, and its coach as the recipient.
 */

type Owner = { contactEmail: string | null } | null | undefined;
type Org = { name: string; shortName: string } | null | undefined;

export interface AdminPurchaseSource {
  id: string;
  createdAt: Date;
  paidAt: Date | null;
  status: string;
  amountCents: number;
  processorFeeCents: number;
  platformFeeCents: number;
  ownerNetCents: number;
  recipientType: string | null;
  recipientOwnerAccountId: string | null;
  recipientOrganizationId: string | null;
  viewer: { email: string | null; phoneE164: string | null };
  game: { id: string; title: string; ownerAccount?: Owner } | null;
  channel: { id: string; teamSlug: string; displayName: string; organization?: Org } | null;
  event: { id: string; canonicalPath: string; organization?: Org } | null;
  directStream: { id: string; slug: string; title: string; ownerAccount?: Owner } | null;
  /** The game a one-game ticket was bought for; none for a team-wide ticket. */
  directStreamEvent?: { id: string; eventSlug: string; title: string } | null;
  /** A season pass for the team page. */
  seasonPass?: boolean;
}

export function formatAdminPurchase(p: AdminPurchaseSource) {
  let recipientIdentity: string | null = null;
  if (p.recipientType === 'personal') {
    recipientIdentity = p.game?.ownerAccount?.contactEmail ?? p.directStream?.ownerAccount?.contactEmail ?? null;
  } else if (p.recipientType === 'organization') {
    const org = p.channel?.organization ?? p.event?.organization;
    if (org) recipientIdentity = `${org.name} (${org.shortName})`;
  }

  return {
    id: p.id,
    createdAt: p.createdAt,
    paidAt: p.paidAt,
    status: p.status,
    gross: p.amountCents,
    processorFee: p.processorFeeCents,
    platformFee: p.platformFeeCents,
    net: p.ownerNetCents,
    recipientType: p.recipientType,
    recipientIdentity,
    recipientOwnerAccountId: p.recipientOwnerAccountId,
    recipientOrganizationId: p.recipientOrganizationId,
    viewer: { email: p.viewer.email, phoneE164: p.viewer.phoneE164 },
    game: p.game ? { id: p.game.id, title: p.game.title } : null,
    channel: p.channel
      ? {
          id: p.channel.id,
          teamSlug: p.channel.teamSlug,
          displayName: p.channel.displayName,
          orgShortName: p.channel.organization?.shortName ?? null,
        }
      : null,
    event: p.event
      ? { id: p.event.id, canonicalPath: p.event.canonicalPath, orgShortName: p.event.organization?.shortName ?? null }
      : null,
    directStream: p.directStream
      ? { id: p.directStream.id, slug: p.directStream.slug, title: p.directStream.title }
      : null,
    directStreamEvent: p.directStreamEvent
      ? { id: p.directStreamEvent.id, eventSlug: p.directStreamEvent.eventSlug, title: p.directStreamEvent.title }
      : null,
    seasonPass: Boolean(p.seasonPass),
  };
}

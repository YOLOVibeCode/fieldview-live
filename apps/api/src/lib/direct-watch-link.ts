/**
 * A parent's existing access to a paid DirectStream, found by the email they paid
 * with, and the email that hands them their watch link.
 *
 * Used by "Email me my watch link" and by checkout, so a parent who already paid
 * (on another device, or after losing the tab) is sent their link instead of
 * being charged a second time.
 */

import { getEmailProvider } from './email';
import { logger } from './logger';
import { prisma } from './prisma';
import { directStreamWatchUrl } from './receipt-stream-url';

/** The newest active, unexpired entitlement this email holds for the stream, if any. */
export async function findActiveDirectEntitlement(
  directStreamId: string,
  email: string,
  /** The game being asked about. Leave out for the team page, which only a team-wide ticket opens. */
  directStreamEventId?: string | null,
): Promise<{ tokenId: string } | null> {
  // Checkout stores the email as typed, so match it without regard to case.
  const viewers = await prisma.viewerIdentity.findMany({
    where: { email: { equals: email.trim(), mode: 'insensitive' } },
    select: { id: true },
  });
  if (viewers.length === 0) return null;
  return prisma.entitlement.findFirst({
    where: {
      purchase: {
        viewerId: { in: viewers.map((v) => v.id) },
        directStreamId,
        // A ticket for one game opens that game; a team-wide one (no game) opens them all.
        ...(directStreamEventId
          ? { OR: [{ directStreamEventId }, { directStreamEventId: null }] }
          : { directStreamEventId: null }),
      },
      status: 'active',
      validTo: { gte: new Date() },
    },
    select: { tokenId: true },
    orderBy: { validFrom: 'desc' },
  });
}

// Checkout can't be rate limited by IP (a whole crowd shares the school's Wi-Fi),
// so the email it triggers is limited per stream and address instead: repeated
// Pay clicks with a paid email can't flood that inbox.
const WATCH_LINK_RESEND_MS = 5 * 60 * 1000;
const recentWatchLinkSends = new Map<string, number>();

/** True if a watch-link email for this stream and address may go out now (and records it). */
export function claimWatchLinkSend(directStreamId: string, email: string, now = Date.now()): boolean {
  const key = `${directStreamId}|${email.trim().toLowerCase()}`;
  const last = recentWatchLinkSends.get(key);
  if (last !== undefined && now - last < WATCH_LINK_RESEND_MS) return false;
  if (recentWatchLinkSends.size > 5000) {
    for (const [k, at] of recentWatchLinkSends) {
      if (now - at >= WATCH_LINK_RESEND_MS) recentWatchLinkSends.delete(k);
    }
  }
  recentWatchLinkSends.set(key, now);
  return true;
}

/** Emails the watch link. Never throws: a failed send is logged, not shown. */
export async function emailDirectWatchLink(input: {
  pageKey: string;
  streamTitle: string;
  email: string;
  tokenId: string;
}): Promise<void> {
  const watchUrl = directStreamWatchUrl(input.pageKey, input.tokenId);
  const text = [
    `Here is your link to watch ${input.streamTitle}:`,
    ``,
    watchUrl,
    ``,
    `Anyone with this link can watch, so keep it to yourself.`,
  ].join('\n');
  try {
    await getEmailProvider().sendEmail({
      to: input.email.trim(),
      subject: `Your FieldView.Live watch link`,
      text,
      html: text.replace(/\n/g, '<br>'),
    });
  } catch (emailError) {
    logger.error({ emailError, pageKey: input.pageKey }, 'Failed to send access link email');
  }
}

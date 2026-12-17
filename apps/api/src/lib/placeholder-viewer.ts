/**
 * Viewer rows FieldView makes up for itself.
 *
 * A name-only guest is stored under anon-<session>@guest.fieldview.live, and a coach
 * signed in to their own page under admin@<team>.fieldview.live. Nobody reads mail at
 * either, and nobody may sign up as one: a guest stays a guest on pages that ask for an
 * email, and the coach's row is the coach's.
 */

const GUEST_DOMAIN = 'guest.fieldview.live';

/** The address a name-only guest is stored under. */
export function guestViewerEmail(sessionId: string): string {
  return `anon-${sessionId}@${GUEST_DOMAIN}`;
}

/** True for an address FieldView made up, which is never somebody's sign-up address. */
export function isPlaceholderViewerEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return e.endsWith(`@${GUEST_DOMAIN}`) || /^admin@[^@\s]+\.fieldview\.live$/.test(e);
}

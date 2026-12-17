/**
 * The name a guest typed to join with just a name.
 *
 * Kept per page (the older key) and once for the device, so a guest who gave a name
 * on one game is not asked again on the next.
 */

const LAST_NAME_KEY = 'fieldview_guest_name';
const pageKey = (slug: string) => `fieldview_guest_name_${slug}`;

/** The name saved for this page, else the last one used on this device. */
export function savedGuestName(slug: string | null | undefined): string | null {
  try {
    return (slug ? localStorage.getItem(pageKey(slug)) : null) || localStorage.getItem(LAST_NAME_KEY) || null;
  } catch {
    return null;
  }
}

export function saveGuestName(slug: string | null | undefined, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  try {
    if (slug) localStorage.setItem(pageKey(slug), trimmed);
    localStorage.setItem(LAST_NAME_KEY, trimmed);
  } catch {
    // Storage unavailable (private mode): the name still works for this visit.
  }
}

/**
 * A name-only guest has no email: the server stores them under a made-up address.
 * It marks the saved sign-in as a guest's, which is not carried to pages that ask for an email.
 */
const GUEST_EMAIL_DOMAIN = '@guest.fieldview.live';

export function guestEmail(sessionId: string): string {
  return `anon-${sessionId}${GUEST_EMAIL_DOMAIN}`;
}

export function isGuestEmail(email: string | null | undefined): boolean {
  return !!email && email.trim().toLowerCase().endsWith(GUEST_EMAIL_DOMAIN);
}

/** Forgets a saved name the server refused, so the page asks again instead of retrying it. */
export function forgetGuestName(slug: string | null | undefined): void {
  try {
    if (slug) localStorage.removeItem(pageKey(slug));
    localStorage.removeItem(LAST_NAME_KEY);
  } catch {
    // Nothing to forget.
  }
}

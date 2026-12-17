'use client';

/**
 * The newest announcement from FieldView, for any page: it loads the list itself and
 * shows nothing when there is no news or the viewer closed it.
 */

import { usePlatformAnnouncements } from '@/hooks/usePlatformAnnouncements';

import { PlatformAnnouncementBanner } from './PlatformAnnouncementBanner';

export function PlatformAnnouncements({ className }: { className?: string }) {
  const { banner, dismiss } = usePlatformAnnouncements();
  if (!banner) return null;
  return <PlatformAnnouncementBanner id={banner.id} message={banner.message} onDismiss={dismiss} className={className} />;
}

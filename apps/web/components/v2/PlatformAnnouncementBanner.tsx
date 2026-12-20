'use client';

/**
 * PlatformAnnouncementBanner: news from FieldView, shown above the video on every
 * team and game page. The viewer can close it; the page remembers that per announcement.
 */

import { cn } from '@/lib/utils';

export interface PlatformAnnouncementBannerProps {
  id: string;
  message: string;
  onDismiss: (id: string) => void;
  className?: string;
}

export function PlatformAnnouncementBanner({ id, message, onDismiss, className }: PlatformAnnouncementBannerProps) {
  return (
    <div
      role="region"
      aria-label="Announcement from FieldView"
      data-testid="platform-announcement-banner"
      className={cn(
        'flex items-start gap-3 px-4 py-3',
        'bg-black/85 backdrop-blur-sm border-b border-sky-400/50',
        'text-white text-sm',
        className,
      )}
    >
      <div className="flex-1 min-w-0 py-0.5">
        <p className="break-words">
          <span className="font-semibold text-sky-300">FieldView: </span>
          <span data-testid="platform-announcement-text">{message}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(id)}
        className="shrink-0 p-2 rounded hover:bg-white/10 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
        aria-label="Close announcement"
        data-testid="btn-dismiss-platform-announcement"
      >
        <span className="text-lg font-bold leading-none" aria-hidden="true">
          ×
        </span>
      </button>
    </div>
  );
}

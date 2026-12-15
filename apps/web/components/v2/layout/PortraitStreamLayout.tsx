'use client';

/**
 * PortraitStreamLayout - Mobile portrait layout for live streams
 *
 * Vertical stack: Video → CompactScoreBar → Tabbed Chat/Bookmarks (+ a Schedule tab that opens the schedule page)
 * Eliminates dead space below the video player.
 */

import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { CompactScoreBar } from '@/components/v2/scoreboard/CompactScoreBar';
import { Scoreboard, type TeamData } from '@/components/v2/scoreboard';
import type { OverlayCrowdsourceProps } from '@/components/v2/scoreboard/overlayCrowdsource';
import { Badge } from '@/components/v2/primitives';

export type PortraitTab = 'chat' | 'bookmarks' | 'plays';

export interface PortraitStreamLayoutProps {
  /** Video player + overlays (StreamPlayer, status overlays, bookmark controls, paywall) */
  videoSection: ReactNode;

  /** Scoreboard data */
  homeTeam: TeamData;
  awayTeam: TeamData;
  period?: string;
  time?: string;
  sportId?: string;
  scoreboardEnabled: boolean;
  scoreboardEditable: boolean;
  onScoreUpdate?: (team: 'home' | 'away', newScore: number) => void;
  crowdsource?: OverlayCrowdsourceProps;

  /** Chat content (rendered as embedded) */
  chatContent: ReactNode;
  chatMessageCount: number;
  chatEnabled: boolean;

  /** Bookmark panel content (rendered inline) */
  bookmarkContent: ReactNode;
  bookmarkCount: number;
  bookmarksAvailable: boolean;

  /** Play-by-play feed content */
  playsContent?: ReactNode;
  playsAvailable?: boolean;
  playsCount?: number;

  /**
   * The team schedule (or a game page's link back to it). Mounted but never shown here: it still
   * moves parents to the one live game. Too tight to read under the video, so the Schedule tab
   * opens the schedule page at scheduleHref instead.
   */
  scheduleContent?: ReactNode;
  scheduleHref?: string | null;

  /** External tab control (optional - for keyboard shortcut integration) */
  activeTab?: PortraitTab;
  onTabChange?: (tab: PortraitTab) => void;
}

export function PortraitStreamLayout({
  videoSection,
  homeTeam,
  awayTeam,
  period,
  time,
  sportId,
  scoreboardEnabled,
  scoreboardEditable,
  onScoreUpdate,
  crowdsource,
  chatContent,
  chatMessageCount,
  chatEnabled,
  bookmarkContent,
  bookmarkCount,
  bookmarksAvailable,
  playsContent,
  playsAvailable = false,
  playsCount = 0,
  scheduleContent,
  scheduleHref = null,
  activeTab: controlledTab,
  onTabChange,
}: PortraitStreamLayoutProps) {
  const [internalTab, setInternalTab] = useState<PortraitTab>('chat');
  const [scoreboardExpanded, setScoreboardExpanded] = useState(false);

  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = onTabChange ?? setInternalTab;

  const showTabs = Boolean(scheduleHref) || chatEnabled || bookmarksAvailable || playsAvailable;

  return (
    <div className="flex flex-col h-[100dvh] bg-gradient-to-b from-black via-gray-900 to-black">
      {/* Video section — fixed height from aspect ratio */}
      <div className="relative w-full aspect-video shrink-0 bg-black">
        {videoSection}
      </div>

      {/* Compact score bar — always visible when scoreboard enabled */}
      {scoreboardEnabled && (
        <CompactScoreBar
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          period={period}
          time={time}
          sportId={sportId}
          isExpanded={scoreboardExpanded}
          onToggleExpand={() => setScoreboardExpanded(prev => !prev)}
          crowdsource={crowdsource}
        />
      )}

      {/* Expanded scoreboard — animates open/closed */}
      {scoreboardEnabled && (
        <div
          className={cn(
            'overflow-hidden transition-all duration-300 ease-out shrink-0',
            'bg-[var(--fv-color-bg-secondary)]/90 backdrop-blur-md',
            scoreboardExpanded
              ? 'max-h-[min(180px,30vh)] opacity-100 border-b border-[var(--fv-color-border)]'
              : 'max-h-0 opacity-0',
          )}
        >
          <div className="p-3">
            <Scoreboard
              homeTeam={homeTeam}
              awayTeam={awayTeam}
              period={period}
              time={time}
              mode="minimal"
              editable={scoreboardEditable}
              onScoreUpdate={onScoreUpdate}
              data-testid="scoreboard-portrait-expanded"
            />
          </div>
        </div>
      )}

      {/* Tab bar: Chat / Bookmarks */}
      {showTabs && (
        <div
          className={cn(
            'flex shrink-0 h-11',
            'border-b border-[var(--fv-color-border)]',
            'bg-[var(--fv-color-bg-secondary)]',
          )}
        >
          {chatEnabled && (
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2',
                'text-sm font-medium transition-colors',
                activeTab === 'chat'
                  ? 'text-[var(--fv-color-primary-400,#60A5FA)] border-b-2 border-[var(--fv-color-primary-400,#60A5FA)]'
                  : 'text-[var(--fv-color-text-muted)]',
              )}
              data-testid="portrait-tab-chat"
            >
              Chat
              {chatMessageCount > 0 && activeTab !== 'chat' && (
                <Badge count={chatMessageCount} max={9} color="primary" />
              )}
            </button>
          )}
          {bookmarksAvailable && (
            <button
              type="button"
              onClick={() => setActiveTab('bookmarks')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2',
                'text-sm font-medium transition-colors',
                activeTab === 'bookmarks'
                  ? 'text-amber-400 border-b-2 border-amber-400'
                  : 'text-[var(--fv-color-text-muted)]',
              )}
              data-testid="portrait-tab-bookmarks"
            >
              Bookmarks
              {bookmarkCount > 0 && activeTab !== 'bookmarks' && (
                <Badge count={bookmarkCount} max={9} color="warning" />
              )}
            </button>
          )}
          {scheduleHref && (
            <a
              href={scheduleHref}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5',
                'text-sm font-medium transition-colors',
                'text-[var(--fv-color-text-muted)] active:text-[var(--fv-color-primary-400,#60A5FA)]',
              )}
              data-testid="portrait-tab-schedule"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
                <path d="M6 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h1a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1V3a1 1 0 0 1 1-1Zm10 7H4v7h12V9Z" />
              </svg>
              Schedule
            </a>
          )}
          {playsAvailable && (
            <button
              type="button"
              onClick={() => setActiveTab('plays')}
              className={cn(
                'flex-1 flex items-center justify-center gap-2',
                'text-sm font-medium transition-colors',
                activeTab === 'plays'
                  ? 'text-green-400 border-b-2 border-green-400'
                  : 'text-[var(--fv-color-text-muted)]',
              )}
              data-testid="portrait-tab-plays"
            >
              Plays
              {playsCount > 0 && activeTab !== 'plays' && (
                <Badge count={playsCount} max={99} color="success" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Tab content — fills remaining space */}
      <div className="flex-1 min-h-0 flex flex-col">
        {activeTab === 'chat' && chatEnabled ? (
          chatContent
        ) : activeTab === 'bookmarks' && bookmarksAvailable ? (
          bookmarkContent
        ) : activeTab === 'plays' && playsAvailable ? (
          playsContent
        ) : (
          // Fallback when nothing is enabled
          <div className="flex-1 flex items-center justify-center text-[var(--fv-color-text-muted)] text-sm">
            Stream is live
          </div>
        )}
      </div>

      {scheduleContent !== undefined && (
        <div className="hidden" data-testid="portrait-schedule-watcher">
          {scheduleContent}
        </div>
      )}

      {/* Safe area bottom spacer */}
      <div className="shrink-0 pb-[env(safe-area-inset-bottom,0px)]" />
    </div>
  );
}
